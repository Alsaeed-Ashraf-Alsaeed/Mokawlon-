# The image pipeline — variants, compression, caching, Cloud Storage layout

> **Paths into the app's Dart below may name its Firebase build,** which left the app with Firebase in API-ONLY
> (f4894927, owner 2 Nov 2026): such a path is the history this specification was written from, not a file to
> keep in step with. The app's live code is its API build (`mobile-app/lib/data/api/`).

Reverse-engineered from the Flutter app at `/Users/elsaid/me/Mokawlon-/mobile-app`,
the Cloud Functions at `/Users/elsaid/me/Mokawlon-/functions`, and the rules at the
repo root. Every statement below was read out of the Dart / JS / rules source.
Anything not verified in code is in §11 (open questions), not asserted above it.

Primary sources, read in full:

- `lib/data/images/image_variants.dart` (257 lines) — **the whole policy**: the ladder, the
  object naming, the URL derivation, the compressor bound
- `lib/data/images/image_disk_cache.dart` (36) — the on-disk byte cache
- `lib/data/web_services/users_firestore/firebase_storage.dart` (351) — the uploader
- `lib/ui/widgets/home/remote_image.dart` (301) — `RemoteImage` and `RemoteAvatar`, the **only**
  network-image renderers in the app
- `lib/ui/widgets/request/site_photos.dart` (627) — `SitePhotoPicker`, `SitePhotoStrip`,
  `SitePhotoViewer`, `SitePhotoThumbnail`
- `storage.rules` (79) — the bucket's two prefixes
- `backend/rules-tests/storage.test.js` (131) — the emulator proof behind the tokenless-URL scheme
- `test/image_compression_test.dart` (206) — the ladder's behavioural contract
- `test/remote_image_test.dart` (143) — the renderer's behavioural contract
- `lib/styles/motion.dart` (203) — every duration and curve named below

Read in part: `lib/logic/users_cubit/user_cubit.dart` (the profile-photo and verification
upload paths), `lib/logic/chat_cubit/chat_cubit.dart` (`sendImage`),
`lib/ui/widgets/profile/profile_sheets.dart` (`_AddGoodSheet`, `_AddProjectSheet`),
`lib/ui/widgets/profile/profile_shell.dart` (`ProfileImagePicker`),
`lib/ui/pages/verification_page.dart`, `lib/ui/pages/verification_admin_page.dart`,
`lib/ui/pages/chat_room_page.dart`, `lib/ui/pages/full_good_page.dart`,
`lib/ui/pages/idea_photo_page.dart`, `lib/ui/pages/idea_gallery_page.dart`,
`lib/ui/pages/ideabooks_page.dart`, `lib/ui/pages/each_worker_page.dart`,
`lib/ui/pages/sponsored_ad_page.dart`, `lib/ui/pages/sponsored_ad_form_page.dart`,
`lib/ui/widgets/good_card.dart`, `lib/ui/widgets/contractor_card.dart`,
`lib/ui/widgets/project_card.dart`, `lib/ui/widgets/applications_section.dart`,
`lib/ui/widgets/home/home_header.dart`, `lib/ui/widgets/home/recently_viewed.dart`,
`lib/ui/widgets/home/rated_workers_carousel.dart`, `lib/ui/widgets/home/animations.dart`,
`lib/ui/widgets/sponsored/sponsored_card.dart`, `lib/ui/widgets/ideas/idea_tile.dart`,
`lib/ui/widgets/ideas/save_to_ideabook_sheet.dart`, `lib/ui/widgets/profile/profile_sub_pages.dart`,
`lib/data/models/{asked_service,sponsored_ad,idea,chat_message,good,project,company}_model.dart`,
`lib/data/models/json_parsing.dart`, `lib/data/privacy_policy.dart`,
`lib/styles/app_theme.dart`, `lib/styles/my_style.dart`, `lib/main.dart`,
`backend/functions/index.js`, `firestore.rules`, `firebase.json`, `pubspec.yaml`,
`test/site_photos_test.dart`, `AGENTS.md`, `webapp/README.md`.

---

## 0. The one-paragraph model

Every photo a user picks is **re-encoded three times on the device** and uploaded as
**three sibling objects** into one flat, world-readable Cloud Storage prefix, `images/`.
The three sizes are a *resolution ladder*: short edges of **240 / 480 / 1280 px** at WebP
qualities **78 / 80 / 82**. Only the largest rung's **download URL** is ever persisted —
into Firestore, on the request / listing / message / profile document. The two smaller
rungs are addressed by **rewriting that URL as a string**: the object id carries a version
marker `t2_`, and a rung is `{stem}_s` or `{stem}_m` inserted before the extension, with
the download token stripped and `?alt=media` appended. That works only because
`storage.rules` grants `allow read: if true` on `images/`, so a tokenless request is served
on its own merits. At render time `RemoteImage` multiplies the CSS box by the device pixel
ratio and picks **the smallest rung whose 240/480/1280 short edge is ≥ the box's longer
device-pixel edge**, falling back up the ladder — never down to a broken image. Bytes are
held in a `flutter_cache_manager` disk cache (800 objects, 90-day stale period) and the
objects are written with `Cache-Control: public, max-age=31536000, immutable`.
Verification documents are the one exception: a single full-size object under
`verificationDocs/{phone}/`, never publicly readable, addressed by **storage path** rather
than by URL, and read only through the Admin SDK (Vision OCR) or by one of two moderator
uids.

```
pick  ->  measure header  ->  compress x3  ->  upload x3 (parallel)  ->  persist ONE url
                                                                              |
render:  css box x DPR  ->  bestFor()  ->  rewrite that url  ->  fetch rung  ->  disk cache
```

---

## 1. Screens and entry points

This area has **no screen of its own**. It is a pipeline that two kinds of call site sit on:
*producers* (an `ImagePicker` call followed by `Storage.uploadImage`) and *consumers*
(`RemoteImage` / `RemoteAvatar`). Both lists below are exhaustive — they come from
`grep -rn 'ImagePicker' lib` and `grep -rn 'RemoteImage(\|RemoteAvatar(' lib`.

### 1.1 Producers — every `ImagePicker` call site in the app

There are **six**, and only six.

| # | File:line | Trigger (Arabic label) | Picker call | Destination |
| --- | --- | --- | --- | --- |
| 1 | `lib/logic/users_cubit/user_cubit.dart:1710-1721` | tapping the avatar on حسابي | `pickImage(source: ImageSource.gallery)` | `users/{phone}.imageUrl` |
| 2 | `lib/ui/widgets/profile/profile_sheets.dart:1160-1179` | `أرفق صوره للسلعه` in إضافه سلعة للبيع | `pickImage(source: ImageSource.gallery)` | `users/{phone}/goods/{date}.imagesUrl` |
| 3 | `lib/ui/widgets/profile/profile_sheets.dart:1336-1356` | `قم بأضافه صوره مشروعك` in أضافة مشروع سابق | `pickImage(source: ImageSource.gallery)` | `users/{phone}.projects[].imageUrl` |
| 4 | `lib/ui/widgets/request/site_photos.dart:100` | `أضف صورة` tile in `SitePhotoPicker` | `pickMultiImage()` — **multi** | `users/{phone}/askedServices/{date}.images` **or** `sponsoredAds/{id}.images` |
| 5 | `lib/ui/pages/chat_room_page.dart:171` | camera icon in the composer, after a two-option sheet | `pickImage(source: camera \| gallery)` | `chats/{chatId}/messages/{id}.imageUrl` |
| 6 | `lib/ui/pages/verification_page.dart:251-254` | `إرفاق صورة الوثيقة (مستحسن)` | `pickImage(source: gallery, maxWidth: 2000)` | `verificationRequests/{phone}.documentPath` — **the private prefix** |

Notes that matter for the rebuild:

- **Only #6 passes any picker-side constraint** (`maxWidth: 2000`, `verification_page.dart:254`).
  Everything else picks at full device resolution and relies entirely on the compressor.
- **Only #4 is multi-select**, and only #5 offers the camera. #5's sheet
  (`chat_room_page.dart:138-166`) is a white `showModalBottomSheet` with
  `BorderRadius.vertical(top: Radius.circular(18.r))` and two `ListTile`s:
  `التقط صورة` (`Icons.photo_camera_outlined`) and `اختر من المعرض`
  (`Icons.photo_library_outlined`), both 22.r in `AppTheme.accent`.
- **#4 is reused by two features** with two different ceilings — see
  `SitePhotoPicker.maxImages` (`site_photos.dart:75`): `kMaxRequestImages = 6`
  (`asked_service_model.dart:89`) for a service request, `kMaxAdImages = 4`
  (`sponsored_ad_model.dart:13`) for a sponsored announcement
  (`sponsored_ad_form_page.dart:371`).

### 1.2 Consumers — every `RemoteImage` call site, with its box

`RemoteImage` is at `lib/ui/widgets/home/remote_image.dart:17`. Sizes are as written in the
Dart; `.w` / `.h` / `.r` are `flutter_screenutil` units against a **400 x 800 design**
(`main.dart:148-149`), so on a 400-logical-pixel-wide phone `1.w == 1.h == 1.r == 1` logical px.

| File:line | What | Box (logical) | `fit` | Rung at DPR 3 |
| --- | --- | --- | --- | --- |
| `profile_shell.dart:817` | `ProfileImagePicker` preview chip | 46 x 46 | cover | small |
| `save_to_ideabook_sheet.dart:188` | photo being saved | 46 x 46 | cover | small |
| `save_to_ideabook_sheet.dart:242` | ideabook cover in the list | 38 x 38 | cover | small |
| `sponsored_ad_form_page.dart:545` | ad photo tile in the form | 56 x 56 | cover | small |
| `profile_sub_pages.dart:411` | portfolio row thumbnail | 68 x 68 | cover | small |
| `profile_sheets.dart:877` | inspiration thumb in the request sheet | 78 x 78 | cover | small (234, three px under the boundary — see §11.7) |
| `site_photos.dart:261` | `_Thumb` in `SitePhotoPicker` (`_kThumb = 78.r`) | 78 x 78 | cover | small (234) |
| `sponsored_card.dart:306` | publisher avatar, laid over the ad cover | 26 x 26 | cover | small |
| `sponsored_ad_page.dart:425` | publisher avatar on the ad page | 48 x 48 | cover | small |
| `good_card.dart:68` | marketplace card photo | 118.w x 138.w | cover | **medium** |
| `each_worker_page.dart:1081` | portfolio tile on a contractor page | 150.w x 100.h | cover | medium |
| `chat_room_page.dart:363` | photo bubble | 210.w x 210.w | cover | **full** (630 > 480) |
| `rated_workers_carousel.dart:316` | ideas strip tile | `cardWidth/n` x 62.h | cover | small…medium |
| `sponsored_card.dart:287` | ad cover on the home strip | ∞ x 95.h | cover | see §9.2 |
| `sponsored_ad_page.dart:651` | ad photo on the detail page | ∞ x 220.h | cover | see §9.2 |
| `site_photos.dart:408` | `SitePhotoStrip` item | 300.w or 190.w x 150.h | cover | medium/full |
| `site_photos.dart:591` | `SitePhotoThumbnail` on a request card | `size` x `size` | cover | caller-dependent |
| `full_good_page.dart:74` | good detail header | 400.w x 300.h | cover | **full** |
| `idea_tile.dart:52` | gallery grid tile (2-col, aspect 0.80) | `constraints` | cover | medium |
| `ideabooks_page.dart:170` | ideabook cover (2-col, aspect 0.82) | `constraints` | cover | medium |
| `idea_photo_page.dart:225` | full-screen idea viewer | `constraints` | **contain** | full |
| `site_photos.dart:506` | `SitePhotoViewer` page | screen w x h | **contain** | full |

`RemoteAvatar` (`remote_image.dart:270`) wraps `RemoteImage` in a `CircleAvatar` +
`ClipOval` and passes `width = height = radius * 2`, `fallbackIcon: Icons.person`. Its nine
call sites, all with their radii:

| File:line | Radius | Box | Rung at DPR 3 |
| --- | --- | --- | --- |
| `rated_workers_carousel.dart:377` | 16.r | 32 x 32 | small |
| `applications_section.dart:1200` | 20.r | 40 x 40 | small |
| `idea_photo_page.dart:288` | 20.r | 40 x 40 | small |
| `project_card.dart:169` | 21.r | 42 x 42 | small |
| `home_header.dart:109` | 23.r | 46 x 46 | small (138 ≤ 240) |
| `contractor_card.dart:100` | 24.r | 48 x 48 | small |
| `full_asked_service_page.dart:246` | 25.r | 50 x 50 | small |
| `recently_viewed.dart:210` | 26.r | 52 x 52 | small |
| `each_worker_page.dart:454` | 44.r | 88 x 88 | **medium** (264 > 240) |

There is **no other network-image renderer anywhere in `lib/`**. `grep -rn
'Image.network\|NetworkImage(' lib` returns nothing; the only `Image.asset` uses are the
splash/welcome art and `RemoteImage`'s own `fallbackAsset` branch
(`remote_image.dart:39`), and the only `Image.file` is the local preview of a
just-picked verification document (`verification_page.dart:213`). The only `Image.memory`
is the moderator's document viewer (`verification_admin_page.dart:414`).

---

## 2. User journeys (numbered, step by step, including every branch)

### 2.1 Upload of a public photo — `Storage.uploadImage(File, String name)`

`lib/data/web_services/users_firestore/firebase_storage.dart:86-175`. This is the single
funnel every public photo goes through; all five public producers in §1.1 call it (directly
or via `UsersCubit.uploadImage`, `user_cubit.dart:1761-1763`).

1. **Mint an object id.** `_uniqueObjectId()` (`firebase_storage.dart:204-208`) returns
   `"${DateTime.now().microsecondsSinceEpoch}_${Random.secure().nextInt(1 << 32).toRadixString(16)}"`,
   e.g. `1758041234567890_9f3ac21b`. The picked file's `name` argument is **ignored** —
   the doc comment at `:88-90` says two users picking `IMG_0001.jpg` used to overwrite each
   other.
2. **GIF branch** (`:101-110`). If `_extensionOf(file.absolute.path) == 'gif'`:
   - if `await file.length() >= 8 * 1024 * 1024` → **throw** `StateError('GIF exceeds the 8 MB upload limit')`;
   - else upload the picked file **verbatim** to `images/{uniqueId}.gif` with
     `contentType: 'image/gif'` and the immutable `Cache-Control`, and return
     `ref.getDownloadURL()`. **No `t2_` marker and no smaller rungs**, deliberately: the
     compressor is single-frame, so a rung would silently strip the animation
     (`:93-100`). Every renderer therefore falls back to the full file.
3. **Measure the source once** — `_sourcePixelSize` (`:290-309`) opens the file with
   `ui.ImmutableBuffer.fromFilePath` and `ui.ImageDescriptor.encoded`, reading **header
   bytes only** (no decode, no ~50 MB bitmap). Returns `null` on failure — e.g. a HEIC on an
   Android build with no HEIF decoder — and the caller degrades to a short-edge-only bound.
4. **Compress the full rung first** (`:120-131`), because it decides the *format* for the
   whole ladder. `_compressVariant` (`:216-250`) tries `webp` → `image/webp`, then falls
   back to `jpg` → `image/jpeg`. If both fail, `_asIs(file)` (`:312-329`) wraps the
   **original bytes** with a content type looked up from the extension.
5. **Compress the smaller rungs** (`:133-146`), sequentially, each pinned to the full
   rung's extension via `only: fullSize.extension` so the derived paths' extensions are
   right. A rung that fails to compress is simply absent from the map.
6. **Decide whether the ladder is complete** (`:152-154`):
   `ladderComplete = smaller.length == ImageVariants.ladder.length - 1` (i.e. **2**).
   - complete → `objectId = 't2_' + uniqueId`
   - incomplete → `objectId = uniqueId` (**no marker**), which makes every renderer treat
     it exactly like a pre-ladder upload.
7. **Upload** (`:156-172`). `fullPath = 'images/{objectId}.{ext}'`. `Future.wait` runs the
   full-size `putFile` **and**, only if `ladderComplete`, the two rung `putFile`s in
   parallel. Each carries `SettableMetadata(contentType: …, cacheControl: 'public,
   max-age=31536000, immutable')` (`_metadata`, `:177-187`).
   - the **full-size** upload is *not* wrapped: a failure propagates out of `uploadImage`;
   - a **rung** upload goes through `_putVariant` (`:193-202`) which catches and
     `debugPrint`s `Storage.uploadImage: variant upload failed for $path: $e`, so a photo is
     never lost because a thumbnail failed.
8. **Return** `await fullRef.getDownloadURL()` — a URL of the form
   `https://firebasestorage.googleapis.com/v0/b/mokawlon-2c4da.appspot.com/o/images%2Ft2_…webp?alt=media&token=…`.
   That string, and nothing else, is what gets written to Firestore.

### 2.2 Upload of a verification document — `Storage.uploadVerificationDocument`

`firebase_storage.dart:47-79`. Three differences from §2.1, all deliberate:

1. `contractorPhone` must be non-empty or it throws
   `ArgumentError('A verification document needs an owner.')` (`:52-54`).
2. **One rung only** — `variant: ImageVariants.full` — because nothing renders it in the
   normal app, so smaller siblings would be objects nobody asks for (`:63-66`).
3. Object path is `verificationDocs/{contractorPhone}/{objectId}.{ext}` (`:70-71`) and the
   method returns **the path**, not a download URL. A download URL carries a bearer token
   that bypasses `storage.rules`, so persisting one would hand out exactly the access the
   rules exist to deny (`:39-44`, mirrored in `storage.rules:47-58`).

Everything else — the WebP→JPEG ladder, the quality-82 compression, the header-only size
read, `keepExif: false` — is the same code path.

### 2.3 Multi-photo journey — `SitePhotoPicker._pick`

`lib/ui/widgets/request/site_photos.dart:95-158`. Every branch:

1. **Guard** (`:96`): return immediately if `!widget.enabled` (the parent sheet is
   submitting) **or** `_uploading > 0` **or** `_remaining <= 0`.
2. `picked = await ImagePicker().pickMultiImage()` (`:100`).
   - throws → `setState(_error = 'تعذر فتح معرض الصور')`, return (`:101-105`).
   - `picked.isEmpty` or `!mounted` → return silently (`:106`).
3. **Trim to the remaining slots** (`:111-112`):
   `accepted = picked.take(maxImages - urls.length)`. The OS picker does not know the
   ceiling, so a customer with 4 already attached can legitimately return holding 6.
   - if trimmed, `_error = 'يمكن إضافة {maxImages} صور كحد أقصى — تم رفع أول {accepted.length} منها'`
   - else `_error = null`
4. `_uploading = accepted.length` — a **count, not a bool** (`:84-87`): a bool would clear on
   the first completion and hide the other three in-flight slots.
5. **Accumulate locally** (`:128`): `accumulated = [...widget.urls]`. The comment at
   `:122-127` records the bug this fixes — `onChanged` reaches the parent's `setState`, but
   `widget.urls` only refreshes a frame later, so two uploads finishing inside one frame
   would both append to the same stale list and the first photo would vanish.
6. **Loop, one photo at a time** (`:131-152`): `cubit.uploadImage(File(f.path), f.path.split('/').last)`.
   - throws → `failed++`
   - `!mounted` → **return immediately** (abandons the rest of the loop)
   - `setState(_uploading--)` after *each* one, so a thumbnail appears as each lands
     (`:143-146`: "an upload over a Saudi mobile connection is measured in seconds per photo")
   - non-empty url → append to `accumulated`, call `onChanged([...accumulated])`
7. **Report failures once, at the end** (`:154-157`):
   - `failed == accepted.length` → `'تعذر رفع الصور، تحقق من الاتصال وحاول مرة أخرى'`
   - `0 < failed < accepted.length` → `'تعذر رفع $failed من الصور'`
   - `failed == 0` → no message

Removal (`_remove`, `:160-164`) rebuilds the list without index *i*, calls `onChanged`, and
clears any error. **It does not delete the Cloud Storage object** — see §9.7.

### 2.4 Chat photo journey

`_sendPhoto` (`chat_room_page.dart`) → `ChatCubit.sendImage`, on the Firebase build. On the API
build the server takes one since 0364 (CHAT-PHOTOS: a private `chat_image` upload, J5 with its upload
id, read at `/api/v1/chats/:id/messages/:messageId/photo`), and the site's `ChatRoomApi` sends them; the app's
API build sends none until the phone lane's half lands: the photo button is drawn only `if (_cubit.takesPhotos)`
(`_composerBar`), and `sendImage` returns `false` at once on `!_store.takesPhotos`.

1. Sheet: camera or gallery, or dismissed (`source == null` → return).
2. `ImagePicker().pickImage(source: source)`; on throw, a `SnackBar` reading
   `'تعذر فتح الكاميرا'` or `'تعذر فتح معرض الصور'` depending on the source.
3. `if (_uploadingImage) return false;` — **one photo at a time per cubit** — and on the API build
   `if (!_store.takesPhotos) return false;` (`ChatCubit.sendImage`).
4. `_uploadingImage = true; _emitRoom();` → the room renders an uploading state; the
   "ابدأ المحادثة" empty state is suppressed while `state.uploadingImage`
   (the room's `build`).
5. `uploadImage` **first**, `sendMessage` **second** (`ChatCubit.sendImage`): a message is
   only written once its photo is reachable, so a dropped connection never leaves a bubble
   pointing at nothing.
6. On any throw: `_uploadingImage = false`, `_emitRoom(error: _describe(error))`, return
   `false` → the page shows `SnackBar('تعذر إرسال الصورة، حاول مرة أخرى')`.
7. `ContentFilter` is **not** run on an image send (`ChatCubit.sendImage`) — it reads
   text and there is none.

### 2.5 Render journey — `RemoteImage.build`

`lib/ui/widgets/home/remote_image.dart:72-111`. In order:

1. `url.isEmpty` → `_fallback()`, **zero network requests** (`:74`).
2. `!width.isFinite || !height.isFinite` → render `_variant(url, onError: _fallback)` with
   **no** `ResizeImage` wrapper and no rung selection (`:81-83`). The comment at `:76-80`
   records the crash this fixes: `width: double.infinity` on the good header once took the
   page down with `Unsupported operation: Infinity or NaN`.
3. Otherwise compute the device-pixel box (`:85-87`):
   ```dart
   final double ratio = MediaQuery.devicePixelRatioOf(context);
   final int boxWidth  = (width  * ratio).round().clamp(1, 4096);
   final int boxHeight = (height * ratio).round().clamp(1, 4096);
   ```
4. `wanted = ImageVariants.bestFor(boxWidth, boxHeight)` and
   `wantedUrl = ImageVariants.urlFor(url, wanted)` (`:93-94`).
5. **`wantedUrl == null`** → `_fullSizeWithPreview(boxWidth, boxHeight)` (`:96-100`). Two
   causes, indistinguishable and treated identically: the box needs the full size, or the
   object is pre-ladder / GIF and has no addressable siblings.
6. **`wantedUrl != null`** → render exactly that one URL, with
   `onError: (_) => _fullSizeWithPreview(boxWidth, boxHeight)` (`:105-110`). A missing rung
   steps **up** the ladder, never down to the fallback icon.

`_fullSizeWithPreview` (`:119-156`):

- `preview = previewFor(full)` — always **medium**, regardless of what `wanted` was;
  `previewUrl = urlFor(url, medium)`.
- `previewUrl == null` (pre-ladder / GIF) → render the full-size image alone, with the
  skeleton placeholder on and `onError → _fallback()`.
- `previewUrl != null` → a `Stack(fit: StackFit.passthrough)` of **two** `Image`s:
  1. the medium rung, `onError → _loading()` (a skeleton under the full-size layer);
  2. the full size on top, `showPlaceholder: false` and
     `onError → const SizedBox.shrink()` — a failed full-size fetch must leave the preview
     showing, because painting the fallback icon over a picture that loaded perfectly well
     "would be the widget breaking its own display" (`:128-135`).

This is confirmed by `test/remote_image_test.dart:74-85`: a 400x300 box at DPR 3 issues
**exactly two** requests, medium then full, in that paint order.

### 2.6 Moderator's verification-document journey

`verification_admin_page.dart:369-419`. Not a `RemoteImage` path at all:

1. `_DocumentImage` calls `FirebaseStorage.instance.ref(path).getData(8 * 1024 * 1024)`
   (`:384-385`) — **bytes**, through the moderator's authenticated session, because a
   download URL would be a bearer token that outlives the rules.
2. While pending: a `160.h` `Colors.grey.shade100` (`#F5F5F5`) box, radius `12.r`, with a
   `CircularProgressIndicator(strokeWidth: 2)`.
3. `data == null` → a `60.h` box with `'تعذر تحميل صورة الوثيقة'`, 12.r, `AppTheme.textFaint`
   = `rgba(0,0,0,0.38)`.
4. Success → `Image.memory(data, height: 220.h, width: double.infinity, fit: BoxFit.cover)`
   inside `ClipRRect(borderRadius: 12.r)`.

---

## 3. State model

### 3.1 The ladder — `ImageVariant` and `ImageVariants`

`lib/data/images/image_variants.dart`. A pure module: **no Firebase, no `dart:io`** (`:38-41`),
precisely so both the uploader and the renderer can depend on it without depending on each
other.

`ImageVariant` (`:5-35`) has five fields:

| Field | Line | Meaning |
| --- | --- | --- |
| `name` | `:15` | debugging and the temp-file stem only (`_small`, `_medium`, `_full`) |
| `suffix` | `:20` | inserted before the extension; **empty for the largest rung** |
| `shortEdge` | `:25` | the **only** dimension a rung guarantees — every "is this big enough" question is asked against this number |
| `longEdge` | `:28` | ceiling on the other dimension, so a panorama cannot balloon |
| `quality` | `:32` | WebP quality, rising with the rung |

`bool get isFullSize => suffix.isEmpty` (`:34`).

**The three rungs, exactly as declared:**

| Rung | Line | `name` | `suffix` | `shortEdge` | `longEdge` | `quality` |
| --- | --- | --- | --- | --- | --- | --- |
| small | `:82-88` | `small` | `_s` | **240** | **360** | **78** |
| medium | `:96-102` | `medium` | `_m` | **480** | **720** | **80** |
| full | `:113-119` | `full` | `''` (none) | **1280** | **1920** | **82** |

`static const List<ImageVariant> ladder = [small, medium, full];` (`:122`) — **smallest
first**, and `bestFor` walks it in order.

The sizing rationale, verbatim from the source:

- 240 "covers a 40-logical-radius avatar on a 3x phone, which is every avatar in the app
  bar one" (`:80-81`) — the exception being `each_worker_page.dart:454`'s 44.r.
- 480: "A marketplace card paints 118x138 logical, which is 354x414 device pixels on a 3x
  phone. 480 covers that natively — the 200px thumbnail this started from had to be blown
  up 2x" (`:90-95`).
- 1280: "sized off the largest box any screen paints a photo into (the good header, ~400x300
  logical) on a 3x phone: covering that needs about 1233x1001 device pixels" (`:104-108`).
- `longEdge` "is what stops a panorama: 4000x1000 pinned to a 1280 short edge alone would
  upload at 5120x1280" (`:110-112`).

### 3.2 The scheme marker

```dart
static const String schemeMarker = 't2_';   // image_variants.dart:135
```

Prefixed to the object id **only when all three rungs were produced**. It is a *promise*
that the siblings exist, and a *version*: "`t2` because `t1` named a two-rung layout with a
`_thumb` suffix. Bumping rather than reusing is the cheap half of this design: an object
written under an older marker simply stops offering variants and is served full-size, which
is correct rather than broken" (`:127-133`).

Three classes of object id therefore exist in the bucket, and a client must handle all three:

| Object id shape | Example | Siblings? |
| --- | --- | --- |
| `t2_{micros}_{hex}` | `t2_1758041234567890_9f3ac21b` | **yes**, `_s` and `_m` |
| `{micros}_{hex}` | `1758041234567890_9f3ac21b` | no — compression partially failed, **or** it is a GIF |
| `t1_…` / anything else | `t1_1699999999_cd34` | no — pre-ladder, superseded scheme |

### 3.3 `RemoteImage`'s own state

`RemoteImage` is a **`StatelessWidget`** (`remote_image.dart:17`). It holds no state at all:
every decision is recomputed in `build` from `url`, `width`, `height`, `fit` and
`MediaQuery.devicePixelRatioOf(context)`. The only mutable state in the whole render path
lives in Flutter's `ImageCache` (in-memory, decoded bitmaps) and `ImageDiskCache` (on-disk,
encoded bytes).

Constructor parameters (`:18-27`):

| Param | Default | Effect |
| --- | --- | --- |
| `url` | required | empty string → fallback, no request |
| `width`, `height` | required | logical pixels; non-finite is tolerated (§2.5 step 2) |
| `fit` | `BoxFit.cover` | drives both the paint *and* the decode axis (§3.5) |
| `fallbackAsset` | `null` | a bundled asset painted instead of the icon box |
| `fallbackIcon` | `null` → `Icons.image_not_supported_outlined` | glyph in the fallback box |
| `backgroundColor` | `null` → `MyStyles.c1` = `#BBDEC0` | fallback box ground |

### 3.4 The disk cache

`lib/data/images/image_disk_cache.dart`:

```dart
static const String _key         = 'mokawlonImages';    // :17
static const Duration _stalePeriod = Duration(days: 90); // :26
static const int _maxObjects     = 800;                  // :33
static final CacheManager instance = CacheManager(
  Config(_key, stalePeriod: _stalePeriod, maxNrOfCacheObjects: _maxObjects));
```

The 90 days is **not** a freshness window: "Uploads are addressed by a generated,
never-reused object id, so the bytes behind a given URL cannot change — there is no such
thing as a stale entry here, only an evicted one. The period exists to reclaim space from
photos whose listing was deleted" (`:19-25`). The 800-object ceiling is sized as "roughly a
full marketplace plus the profiles around it. Thumbnails run ~30 KB and full-size photos
~250 KB, so the realistic ceiling is well under 100 MB" (`:28-32`).

Every fetch in the app goes through it, because `_variant` always builds
`CachedNetworkImageProvider(source, cacheManager: ImageDiskCache.instance)`
(`remote_image.dart:214-217`).

### 3.5 The decode budget — `_decodedAt`

`remote_image.dart:181-201`. This is separate from rung selection and equally load-bearing.
The bytes are wrapped in `ResizeImage(bytes, width: …, height: …, policy:
ResizeImagePolicy.fit, allowUpscaling: false)`.

`ResizeImagePolicy.fit` is `BoxFit.contain`-shaped: it decodes the largest image that fits
**inside** the box. Handing that to a `BoxFit.cover` paint is a contradiction — cover then
scales the contained bitmap back up. The comment at `:161-173` measures it: on a 118x138
card at 3x this decoded a landscape photo at 363x272 and stretched it to 363x426, a **57%
blow-up**, "which is why the list read as blurry no matter how good the upload was."

The fix is to constrain **one axis only** and let the other overshoot, which is exactly what
cover crops away. The rule:

```dart
pinsOneAxis = fit == cover || fit == fitWidth || fit == fitHeight;
bindWidth   = !pinsOneAxis || fit == fitWidth || (fit == cover && boxWidth >= boxHeight);
bindHeight  = !pinsOneAxis || !bindWidth;
```

| `fit` | width bound | height bound |
| --- | --- | --- |
| `cover`, box wider or square | `boxWidth` | — |
| `cover`, box taller | — | `boxHeight` |
| `fitWidth` | `boxWidth` | — |
| `fitHeight` | — | `boxHeight` |
| `contain` / `fill` / `scaleDown` / `none` / `fitBox` | `boxWidth` | `boxHeight` |

Verified by `test/remote_image_test.dart:113-142`: a 118x138 cover box yields
`resize.height == 414, resize.width == null, allowUpscaling == false`; the same box with
`BoxFit.contain` yields `354 x 414`.

In practice only two fits are ever used (`grep` over all call sites): the default `cover`,
and `contain` at `idea_photo_page.dart:229` and `site_photos.dart:513`.

---

## 4. Firestore reads and writes (exact paths, filters, orderBy, limits, cursors)

The image pipeline itself performs **no Firestore query**. It writes URL *strings* into
documents other features own, and reads them straight back off the model. There is no
`images` collection, no per-photo document, and no metadata (width, height, byte size,
blurhash) stored anywhere — see §9.6 and §10.6 for what that costs on the web.

### 4.1 Where an image URL is persisted

| Firestore path | Field | Shape | Written by |
| --- | --- | --- | --- |
| `users/{phone}` | `imageUrl` | one full-size URL | `UsersFirestore.updateImageUrl` (`users_firestore.dart:217-224`) |
| `users/{phone}` | `projects` | array of `{name, date, comment, imageUrl}` | `FieldValue.arrayUnion` (`users_firestore.dart:613`) |
| `users/{phone}/goods/{date}` | `imagesUrl` | **one** URL, singular field name despite the plural | `addNewGood2` (`users_firestore.dart:429-432`) |
| `users/{phone}/askedServices/{date}` | `images` | array, ≤ 6 | request create / edit |
| `users/{phone}/askedServices/{date}` | `inspirationImages` | array, ≤ 6 | carried from a دفتر أفكار |
| `sponsoredAds/{id}` | `images` | array, ≤ 4 | `sponsored_ads_firestore.dart:92` |
| `sponsoredAds/{id}` | `publisherImageUrl` | one URL, snapshotted at publish time | ditto |
| `chats/{chatId}/messages/{id}` | `imageUrl` | one URL, **key omitted entirely** on a text message | `ChatFirestore.sendMessage` |
| `verificationRequests/{phone}` | `documentPath` | a **storage path**, not a URL | `submitVerification` |

Two document ids double as timestamps: `users/{phone}/goods/{date}` and
`users/{phone}/askedServices/{date}` are keyed by the app-wide
`DateTime.now().toString()` string.

### 4.2 What the rules allow

`firestore.rules`, the image-relevant clauses:

```
askedServices create :430-447   isBoundedList('images', 6) && isBoundedList('inspirationImages', 6)
askedServices update :454-465   same two, plus counterMovesForward('applicationsCount'/'views')
sponsoredAds  create :698       isBoundedList('images', 4)
sponsoredAds  update :722       isBoundedList('images', 4)
goods                :553       isString('imagesUrl', 800)
chat messages create :900-902   isString('imageUrl', 2048)
chats (preview)      :301,:313  isString('imageUrl', 800)
```

`isBoundedList` (`:222-226`) can only check **list-ness and size** — "rules cannot look
inside a list" (`:421-424`). So the URL strings themselves are entirely unvalidated
server-side. The client compensates twice over:

- **on the way in**, at the model constructor: `AskedService` truncates with
  `.take(kMaxRequestImages)` (`asked_service_model.dart:254-262`), `SponsoredAd` with
  `.take(kMaxAdImages)` (`sponsored_ad_model.dart:186-190`);
- **on the way out**, in `fromJson`: every element that is not a non-empty `String` is
  dropped and the survivors are `.trim()`ed (`asked_service_model.dart:426-434`) —
  "every element here is handed straight to an image loader on somebody else's screen"
  (`:423-425`). `test/site_photos_test.dart:56-74` pins this: `[url, 42, '', '   ', null,
  ['nested'], '  url2  ']` → `[url, url2]`.

**The app has no Firebase Auth for ordinary users**, so `request.auth` is null everywhere
and these documents are writable by anyone who can reach the project. That is stated
plainly in `storage.rules:5-13` and is the reason for the defensive parsing above.

---

## 5. Cloud Function calls (name, request shape, response shape, failure handling)

The client **never calls a Cloud Function for an image**. There is no resize function, no
signed-URL minter, no upload proxy, and no Firebase Extension in the repo
(`firebase.json` declares only `functions`, `firestore`, `storage`, `hosting`, `emulators`).
Two functions touch stored objects, both server-side and both on the verification path.

### 5.1 `scanDocument(objectPath, expectedDigits)` — internal helper

`backend/functions/index.js:821-843`. Not callable; invoked from the trigger below.

- **Reads**: `gs://{admin.storage().bucket().name}/{objectPath}` via
  `visionClient().textDetection(...)`. The Admin SDK bypasses `storage.rules`, which is how
  a prefix that is `allow read: if false` to clients is still machine-readable
  (`storage.rules:47-58`).
- **Client is lazy** (`:792-799`) so a deploy that never scans does not require the Vision
  API to be enabled.
- **Normalisation**: `digitsFromOcr` (`:779-789`) folds Arabic-Indic numerals
  `٠١٢٣٤٥٦٧٨٩` (`U+0660`–`U+0669`) to ASCII and turns every other character into a space —
  "A Saudi commercial registration is routinely printed in Arabic-Indic numerals, which a
  naive digit filter erases entirely". Then `.replace(/[^0-9]/g, '')` squeezes it into one
  contiguous run before `includes(expectedDigits)`.
- **Returns** `{ok: boolean, matched: boolean, reason: string}`.
  - no `objectPath` → `{ok:false, matched:false, reason:'no document'}`
  - no text found → `{ok:false, matched:false, reason:'no text found'}`
  - throw → logs `scanDocument failed` and returns `{ok:false, matched:false, reason: err.message}`
- **Direction of use, stated explicitly** (`:801-816`): a match is *corroboration, never
  proof*; only a **mismatch** is acted on. "A scan failure is an operational problem, never
  the contractor's fault."

### 5.2 `onVerificationRequestCreated` — Firestore trigger

`backend/functions/index.js:870-…`, `onDocumentWritten('verificationRequests/{contractorPhone}')`.
Image-relevant part only:

- **Loop guard** (`:884-897`): returns if `previous.submittedAt === request.submittedAt`.
  Measured, not theorised — "the emulator test produced 167 notifications from a single
  submission before this existed."
- Scans **only** when the typed number is already well-formed **and** `request.documentPath`
  is non-empty (`:923-926`) — no point paying for OCR on a malformed number.
- `scan.ok && !scan.matched` → `status = 'rejected'` with the note
  `'رقم الوثيقة لا يطابق الصورة المرفقة. تأكد من الرقم ومن وضوح الصورة.'` (`:929-934`).
- Otherwise the request stays `pending` for a human.

**No function ever deletes a storage object.** `grep -n 'storage' backend/functions/index.js`
returns exactly one hit — line 825, inside `scanDocument`. In particular `exports.deleteAccount`
(`:2267-2390`) purges Firestore documents and the Auth user and leaves every uploaded photo
in the bucket. See §9.7.

---

## 6. Validation rules and error states (exact messages, Arabic where the app shows Arabic)

### 6.1 Hard limits

| Limit | Value | Enforced at |
| --- | --- | --- |
| Object size | `< 8 MiB` | `storage.rules:29-31` and `:60-62`, both prefixes |
| Content type | must match `image/.*` | same two rules |
| GIF size, client-side pre-check | `>= 8 * 1024 * 1024` throws | `firebase_storage.dart:102-104` |
| Photos per service request | 6 (`kMaxRequestImages`) | `asked_service_model.dart:89`, `firestore.rules:445,459` |
| Photos per sponsored ad | 4 (`kMaxAdImages`) | `sponsored_ad_model.dart:13`, `firestore.rules:698,722` |
| References carried from an ideabook | 6 (`kMaxIdeaReferenceImages`) | `idea_model.dart:36` |
| `imagesUrl` string length | 800 | `firestore.rules:553` |
| `imageUrl` on a chat message | 2048 | `firestore.rules:902` |
| Verification document read cap | 8 MiB | `verification_admin_page.dart:385` |
| Picker-side width, verification only | 2000 px | `verification_page.dart:254` |

### 6.2 Every user-visible Arabic string on an image path

| String | Where | When |
| --- | --- | --- |
| `تعذر فتح معرض الصور` | `site_photos.dart:103`, `chat_room_page.dart:177` | the gallery picker throws |
| `تعذر فتح الكاميرا` | `chat_room_page.dart:176` | the camera picker throws |
| `يمكن إضافة {n} صور كحد أقصى — تم رفع أول {k} منها` | `site_photos.dart:117-118` | more picked than slots remain |
| `تعذر رفع الصور، تحقق من الاتصال وحاول مرة أخرى` | `site_photos.dart:156` | **all** uploads in a batch failed |
| `تعذر رفع {n} من الصور` | `site_photos.dart:157` | some uploads failed |
| `تعذر رفع الصورة, برجاء المحاولة مرة أخرى` | `profile_sheets.dart:36` (`_imageFailure`), used at `:1174`, `:1351` | a single-photo upload threw in a profile sheet |
| `تعذر إتمام العملية, برجاء المحاولة مرة أخرى` | `profile_sheets.dart:35` (`_genericFailure`) | the write after the upload threw |
| `يجب إضافه صوره للسلعه وعدم ترك أي الحقول فارغه` | `profile_sheets.dart:1183-1185` | saving a good with `imageUrl.isEmpty` |
| `يجب وضع أسم و وصف للمشروع مع إرفاق صوره له` | `profile_sheets.dart:1364-1366` | saving a project with no photo |
| `تعذر إرسال الصورة، حاول مرة أخرى` | `chat_room_page.dart:193` | `sendImage` returned false |
| `تعذر اختيار الصورة` | `verification_page.dart:264` | the verification picker threw |
| `إرفاق صورة الوثيقة (مستحسن)` / `تغيير الصورة` | `verification_page.dart:233` | button label, before/after a pick |
| `الصورة لا تظهر لأي مستخدم آخر، وتُستخدم للتحقق من مطابقة الرقم فقط.` | `verification_page.dart:241` | caption under that button |
| `تعذر رفع صورة الوثيقة، حاول مرة أخرى` | `user_cubit.dart:1958` | `uploadVerificationDocument` threw |
| `تعذر تحميل صورة الوثيقة` | `verification_admin_page.dart:406` | moderator's `getData` returned null |
| `أضف صورة` | `site_photos.dart:228` | the add tile in `SitePhotoPicker` |
| `اضغط على الصورة لعرضها بالحجم الكامل` | `site_photos.dart:339` | default hint under `SitePhotoStrip` |
| `صورة الموقع` / `صور الموقع ({n})` | `site_photos.dart:336-337` | strip heading, singular / plural |
| `اختياري — حتى 4 صور، ويمكن إضافة صور GIF متحركة (حتى 8 ميجا). الصور العريضة (بالعرض) تظهر أفضل في الغلاف` | `sponsored_ad_form_page.dart:363-364` | ad form photo section |
| `أرفق صوره للسلعه` / `قم بأضافه صوره مشروعك` / `تغيير الصورة` | `profile_sheets.dart:1260,1430`; `profile_shell.dart:801` | `ProfileImagePicker` label |
| `📷 صورة` | `chat_firestore.dart:181` | thread-list preview and push body for a photo with no caption; **duplicated** in `backend/functions/index.js` — the comment at `:178-180` says KEEP THE TWO IN SYNC |
| `تُزال بيانات EXIF المرفقة بالصورة قبل الرفع، بما فيها إحداثيات الموقع التي تسجّلها الكاميرا.` | `privacy_policy.dart` §3 | the privacy promise `keepExif: false` keeps |

Note the two spellings in the profile sheets: `تعذر رفع الصورة, برجاء…` uses a **Latin
comma**, while the site-photo messages use the Arabic `،`. Reproduce both exactly.

### 6.3 Non-user-visible failure states

| State | Behaviour |
| --- | --- |
| WebP encode unavailable | silently falls back to JPEG for the **whole** ladder (`firebase_storage.dart:222-248`) |
| Both encoders fail | `_asIs` uploads the original bytes; `ladderComplete == false`, so **no marker, no rungs** |
| A rung's `putFile` fails | caught, `debugPrint('Storage.uploadImage: variant upload failed for $path: $e')`, upload still succeeds — but the marker is **already** on the object, so `urlFor` will derive a 404ing URL and `RemoteImage` will fall back (§9.4) |
| Source header unreadable | `_sourcePixelSize` returns null → `edgeBound` degrades to `variant.shortEdge` alone, so a panorama is no longer long-edge-capped |
| Rung 404s at render | `onError` → `_fullSizeWithPreview` |
| Full size 404s **with** a preview showing | `SizedBox.shrink()` — the preview stays |
| Full size 404s **without** a preview | `_fallback()` |

---

## 7. Animations and transitions (trigger, duration ms, curve, animated property)

All from `lib/styles/motion.dart` and `lib/ui/widgets/home/animations.dart`.

### 7.1 Image arrival cross-fade

`remote_image.dart:234-256`, inside `Image.frameBuilder`.

| Property | Value |
| --- | --- |
| Trigger | first decoded frame arrives (`frame != null`) |
| Widget | `AnimatedSwitcher` |
| Duration | `AppMotion.medium` = **260 ms** (`motion.dart:18`) |
| In-curve | `AppMotion.enter` = `Curves.easeOutCubic` (`motion.dart:30`) |
| Out-curve | `AnimatedSwitcher`'s default, `Curves.linear` |
| Animated property | opacity (default `FadeTransition` builder), placeholder → image |
| Keys | `ValueKey('placeholder')` → `ValueKey('image')` |

Two short-circuits, both deliberate:

- `wasSynchronouslyLoaded` → return the child unanimated. This covers the cache hit that
  `loadingBuilder` never reports; without it "a cached carousel [would] flicker on every
  rebuild" (`:228-233`).
- `reduceMotion(context)` → return the child unanimated. That is
  `MediaQuery.disableAnimationsOf(context)` (`motion.dart:53-54`).

`loadingBuilder` (`:257-264`) is separate: while `progress != null` it paints `_loading()`
if `showPlaceholder`, else `SizedBox.shrink()`.

### 7.2 The skeleton placeholder

`RemoteImage._loading()` returns `SkeletonBox(width: width, height: height, radius: 0)`
(`remote_image.dart:64-70`). "A carousel of eight spinners reads as eight separate things
going wrong; a block the same shape as the image that is about to land reads as the content
arriving, and keeps the layout from jumping" (`:59-63`).

`SkeletonBox` (`animations.dart:176-259`):

| Property | Value |
| --- | --- |
| Base fill | `MyStyles.c1.withValues(alpha: 0.45)` = `rgba(187, 222, 192, 0.45)` |
| Radius | `0` when used by `RemoteImage` (the default elsewhere is `16.r`) |
| Sweep duration | `AppMotion.shimmer` = **1250 ms**, `..repeat()` (`motion.dart:27`) |
| Mechanism | `ShaderMask(blendMode: BlendMode.srcATop)` over a `LinearGradient` |
| Gradient | `[transparent, Colors.white @ 0.65, transparent]` |
| Stops | `t-0.3`, `t`, `t+0.3` clamped to `[0,1]`, where `t = clock.value * 2 - 1` |
| Direction | RTL: `begin: Alignment(1.0, -0.3)` → `end: Alignment(-1.0, 0.3)` |
| Reduced motion | returns the static base box, no shader |
| Clock | borrowed from an ancestor `ShimmerScope` if one exists, else its own `AnimationController` |

### 7.3 Photo viewer route

`SitePhotoViewer.open` (`site_photos.dart:447-467`):

| Property | Value |
| --- | --- |
| Route | `PageRouteBuilder(opaque: false, barrierColor: Colors.black)` |
| Forward duration | `AppMotion.medium` = **260 ms** |
| Reverse duration | `AppMotion.fast` = **140 ms** (`motion.dart:15`) |
| Transition | `FadeTransition(opacity: animation)` — no curve applied, so linear |

Inside, each page is an `InteractiveViewer(minScale: 1, maxScale: 4)`
(`site_photos.dart:502-503`; the same 1–4 range at `idea_photo_page.dart:219-220`).
`_UploadingThumb` (`site_photos.dart:296-319`) is an `18.r`
`CircularProgressIndicator(strokeWidth: 2, color: AppTheme.accent)` centred in a
`_kThumb` (78.r) `AppTheme.tint` box with radius `12.r`.

---

## 8. Authorisation (who can see this, who can act, what the rules enforce)

### 8.1 `images/` — public by design

```
match /images/{objectId} {
  allow read: if true;
  allow write: if request.resource == null
               || (request.resource.size < 8 * 1024 * 1024
                   && request.resource.contentType.matches('image/.*'));
}
```
`storage.rules:23-33`.

- **Anyone, including a signed-out guest, can read any object.** That is the point:
  "they are rendered to browsers and guests who have no identity at all" (`:19-22`).
  `backend/rules-tests/storage.test.js:63-68` guards it with the comment "If this ever fails, every
  image in the app goes blank at once."
- **Anyone can write.** The app has no Firebase Auth, so "the only available protection is
  making a junk upload cheap to absorb rather than impossible" (`:15-18`).
- `backend/rules-tests/storage.test.js:70-84` also pins that a suffixed sibling reads the same way,
  that `text/html` is refused, and that 9 MiB is refused.

**This public-read grant is the load-bearing assumption behind the entire variant scheme.**
`image_variants.dart:44-75` spells out why, and it is worth restating because a web rebuild
inherits the same coupling:

- Firebase mints a **different download token per object**, so a sibling could normally only
  be located by asking Storage for its URL — a round trip per image, per row, per list,
  costing more than the smaller download saves.
- A download token **bypasses** rules; a request without one is **evaluated against** them.
  Since `images/` is `allow read: if true`, a tokenless URL is served on its own merits.
- This was **measured against the Storage emulator, not assumed**: an `images/` object
  serves tokenless with 200 while a `verificationDocs/` one is refused with 403.
- An earlier draft wrote every rung with one client-chosen token and derived from that; the
  same test showed the backend discarding that token and minting its own, "so the scheme
  would have 403'd on every row of every list."
- The stated failure mode if `images/` ever stops being public: "derived URLs stop resolving
  and every image falls back to the full size it was already using."

### 8.2 `verificationDocs/{contractorPhone}/{objectId}` — closed

```
allow read: if request.auth != null
            && request.auth.uid in ['+966559020008', '+966539783865'];
allow write: if request.resource == null
             || (request.resource.size < 8 * 1024 * 1024
                 && request.resource.contentType.matches('image/.*'));
```
`storage.rules:47-68`.

- Read is granted to **exactly two uids**, which are phone strings because the custom-token
  scheme uses the phone as the uid. The comment demands these stay in sync with
  `Moderators.phones` in `lib/data.dart` and `isModerator()` in `firestore.rules`
  ("KEEP THE THREE IN SYNC", `:59-64`).
- Write is open, same as `images/` — a contractor has no identity to check.
- `backend/rules-tests/storage.test.js:94-112` is titled "THE ONE THAT MATTERS: nobody can read one
  back", and additionally proves that not even the uploading contractor can, and that one
  contractor cannot read another's.
- The Admin SDK bypasses all of this, which is how `scanDocument` reads the object.

### 8.3 Fail-closed catch-all

```
match /{allPaths=**} { allow read, write: if false; }
```
`storage.rules:71-76` — "so a future prefix added by a typo fails closed rather than
inheriting an open rule." `backend/rules-tests/storage.test.js:120-130` proves both an undeclared
prefix and the bucket root are refused.

### 8.4 What this means for a viewer

There is **no per-user visibility** on any public photo. A photo attached to a private-ish
surface — a chat message — is no more protected than a marketplace listing; the model
comment at `chat_message_model.dart:23-29` says so outright: "the thread itself is already
readable under the deployed rules, so the photo is no more exposed than the text beside it."

---

## 9. Edge cases, races and guards

### 9.1 The `bestFor` boundary is inclusive, and it keys on the **longer** edge

```dart
static ImageVariant bestFor(int boxWidth, int boxHeight) {   // :143-150
  final int needed = max(boxWidth, boxHeight);
  for (final ImageVariant variant in ladder) {
    if (variant.shortEdge >= needed) return variant;
  }
  return full;
}
```

- **`>=`, not `>`**: a 240x240 box gets `small`; 241x241 gets `medium`
  (`image_compression_test.dart:86-90`).
- **`max`, not `min`**: `bestFor(10, 400)` and `bestFor(400, 10)` both return `medium`
  (`:80-84`). "the box's longer edge decides, because it is the only one cover is
  guaranteed to have to fill" — `shortEdge` is the only dimension a rung *guarantees*, so
  the box's longer edge is what has to fit inside it.
- Anything above 1280 falls through to `full`; `bestFor(4096, 4096) == full` (`:92-94`).

### 9.2 Infinity, NaN, and the 4096 clamp

`width: double.infinity` reaches `RemoteImage` from at least two real call sites —
`sponsored_card.dart:291` and `sponsored_ad_page.dart:653`. Before the guard at
`remote_image.dart:81-83` this threw `Unsupported operation: Infinity or NaN` inside
`.round()` and took the good header down. The guard renders the **full-size URL** with no
`ResizeImage` at all and lets the paint size it. `test/remote_image_test.dart:103-111` pins
it: exactly one request, for the original URL, and `takeException()` is null.

The `.clamp(1, 4096)` on both axes (`:86-87`) additionally protects against a huge box on a
desktop-class viewport — and, incidentally, makes `bestFor` never see a value that could
overflow.

### 9.3 `urlFor` refuses to guess — five separate declines

`image_variants.dart:179-208`. Each `null` means "use the URL you already have", and each
exists to avoid **one wasted request per row of a list**:

| Condition | Line | Why |
| --- | --- | --- |
| `fullDownloadUrl.isEmpty` | `:180` | nothing to rewrite |
| `variant.isFullSize` | `:181` | the caller already holds this URL |
| no `/o/` in the URL | `:188-189` | not a Firebase Storage download URL at all |
| encoded name empty | `:194` | malformed |
| object id does not start with `t2_` | `:201` | pre-ladder or superseded scheme — no siblings exist |
| object id already carries `_s` / `_m` | `:203` | deriving from a derived URL would compound suffixes |

The object-id extraction is deliberately **scoped to the last path segment**: it finds the
last case-insensitive `%2f` in the encoded name and takes what follows, "so a bucket name or
token that happens to contain a suffix cannot be mistaken for one" (`:196-199`). There is a
regression test for exactly that — a bucket called `my_s.appspot.com` with a token ending
`a_s` still derives correctly (`image_compression_test.dart:177-185`).

A quiet safety property worth knowing: `_uniqueObjectId` produces `{decimal digits}_{hex}`,
and neither `s` nor `m` is a hex digit, so a legitimate object id can never accidentally end
in `_s` or `_m` and trip `_hasVariantSuffix`.

The output URL **drops the query entirely** and replaces it with `?alt=media`:

```dart
return '${fullDownloadUrl.substring(0, nameFrom)}'
       '${pathFor(encodedName, variant)}?alt=media';    // :205-207
```

`alt=media` is what asks Storage for the *bytes* rather than the object's metadata JSON, so
it must be added even when the source URL omitted it (`image_compression_test.dart:196-204`).

### 9.4 The marker can lie, and that is handled

The marker is applied when all three rungs **compressed**, but a rung's *upload* can still
fail silently (`_putVariant` swallows). The object is then marked `t2_` with a missing
sibling. `RemoteImage` absorbs this: `onError` on the wanted rung → `_fullSizeWithPreview`
(`remote_image.dart:109`), which is one wasted request and a correct picture. The
alternative — verifying each rung after upload — is not done.

### 9.5 The preview layer is always **medium**, never "one below wanted"

`_fullSizeWithPreview` calls `previewFor(ImageVariants.full)` (`remote_image.dart:120`),
hard-coding `full` rather than passing the rung that was wanted. Consequences:

- A box that wanted `small` and failed does **not** try `medium` alone; it goes straight to
  `medium (preview) + full (over it)`.
- On a detail page the medium rung is very often already on disk, because whatever list led
  the user here painted it — so it lands on the first frame and the full size resolves over
  it (`:113-118`). "The alternative — a skeleton until the full download arrives — is the
  same wait, spent looking at nothing."
- The preview layer is decoded at its own small native size (`allowUpscaling: false`), "so
  this layer costs a 480px bitmap and is stretched by the paint, which is exactly the blurry
  preview wanted" (`:146-150`).

### 9.6 No stored dimensions anywhere

Nothing persists a photo's width, height, aspect ratio, byte size or dominant colour. The
consequence is visible in the ideas gallery: `idea_gallery_page.dart:508-513` uses a fixed
`childAspectRatio: 0.80` because "the photos have no stored dimensions, so a masonry layout
would have to decode every image before it could lay out the first row." Any web design that
wants intrinsic sizing has to solve this from scratch (§10.6).

### 9.7 Objects are never deleted

- Removing a photo from a picker (`site_photos.dart:160-164`) rewrites the array only.
- Deleting a listing, request, ad or message deletes the Firestore document only.
- `exports.deleteAccount` (`backend/functions/index.js:2267-2390`) purges Firestore and the Auth user
  and never touches Storage.
- There is no `deleteObject` / `ref().delete()` call anywhere in `lib/`.

So the bucket accumulates orphans, and the 90-day disk-cache stale period is the *client's*
way of reclaiming space, not the server's.

### 9.8 Concurrency guards

| Guard | Where | Protects against |
| --- | --- | --- |
| `if (_uploadingImage) return false;` | `ChatCubit.sendImage` | two photos in flight in one chat room |
| `if (!widget.enabled \|\| _busy \|\| _remaining <= 0) return;` | `site_photos.dart:96` | picking while submitting or full |
| `_uploading` as an **int** | `site_photos.dart:87` | a bool clearing on the first of four completions |
| `accumulated` local list | `site_photos.dart:128` | two completions in one frame both appending to a stale `widget.urls` |
| `.take(_remaining)` | `site_photos.dart:111` | the OS picker returning more than the ceiling |
| `if (!mounted) return;` after every await | `site_photos.dart:141`, `profile_sheets.dart:1168` etc. | `setState` on a popped sheet |
| `busy ? null : onPick` | `profile_shell.dart:788` | a second pick while one uploads |
| `submittedAt` equality | `backend/functions/index.js:895-897` | the verification trigger re-triggering on its own write |

### 9.9 The `pathFor` string surgery, precisely

```dart
static String pathFor(String objectPath, ImageVariant variant) {   // :162-170
  if (variant.isFullSize) return objectPath;
  final int separator = objectPath.lastIndexOf('/');
  final int dot = objectPath.lastIndexOf('.');
  if (dot <= separator || dot <= 0) return '$objectPath${variant.suffix}';
  return '${objectPath.substring(0, dot)}${variant.suffix}${objectPath.substring(dot)}';
}
```

- `images/abc.webp` + medium → `images/abc_m.webp`
- `images/abc.webp` + full → `images/abc.webp` (unchanged)
- `images/abc` (no extension) + small → `images/abc_s`
- It is called on **both** a raw path (from the uploader) and a **percent-encoded** name
  (from `urlFor`, where `/` appears as `%2F`, so `separator == -1`). Both work.

### 9.10 A behaviour the tests explicitly pin, in case a rebuild "improves" it

`test/remote_image_test.dart:87-93`: a pre-ladder URL on a 118x138 box issues **one**
request, for the original URL. Do not "optimise" this by probing for a `_s` sibling — the
comment says "guessing one would spend a 403 per row."

---

## 10. Web conversion notes (no browser equivalent, what changes, what must be rebuilt differently)

### 10.1 The exact rung-selection rule, restated for a browser

The Flutter rule is `bestFor(round(cssW * dpr), round(cssH * dpr))` keyed on `max`. The
faithful JavaScript port:

```ts
export const LADDER = [
  { name: 'small',  suffix: '_s', shortEdge: 240,  longEdge: 360,  quality: 78 },
  { name: 'medium', suffix: '_m', shortEdge: 480,  longEdge: 720,  quality: 80 },
  { name: 'full',   suffix: '',   shortEdge: 1280, longEdge: 1920, quality: 82 },
] as const;

const SCHEME_MARKER = 't2_';

/** cssW/cssH in CSS pixels; dpr from window.devicePixelRatio (default 1 on the server). */
export function bestFor(cssW: number, cssH: number, dpr: number) {
  const clamp = (v: number) => Math.min(4096, Math.max(1, Math.round(v * dpr)));
  const needed = Math.max(clamp(cssW), clamp(cssH));      // NOTE: max, not min
  return LADDER.find(v => v.shortEdge >= needed) ?? LADDER[2];
}
```

Worked examples, all matching `test/image_compression_test.dart:69-94` and the app's real boxes:

| CSS box | DPR 1 | DPR 2 | DPR 3 |
| --- | --- | --- | --- |
| 32 x 32 avatar | small | small | small |
| 46 x 46 avatar | small | small | small (138) |
| 88 x 88 avatar | small | small (176) | **medium** (264) |
| 118 x 138 card | small (138) | **medium** (276) | medium (414) |
| 190 x 150 strip | small (190) | medium (380) | **full** (570) |
| 210 x 210 chat bubble | small (210) | medium (420) | **full** (630) |
| 400 x 300 header | medium (400) | **full** (800) | full (1200) |
| viewport-size viewer | depends | full | full |

The 2x row matters in practice: `AGENTS.md` notes the project's only sanctioned emulator is
720x1280 @ density 320, i.e. **2x**, and "it exercises a different rung of the resolution
ladder than a 3x device."

`devicePixelRatio` on the web is **fractional and mutable** in a way it never is on the
phone: 1.25, 1.5, 1.75 on Windows scaling, and it changes live on a browser zoom or a
monitor move. Two consequences:

- do the `Math.round` exactly as the Dart does, so 1.5 x 138 = 207 → `small` and not a
  half-pixel comparison;
- if you re-run selection on a DPR change, do it through a **`matchMedia(`(resolution:
  Xdppx)`)`** listener rather than a resize handler, and accept that the browser will
  already have the old rung cached — swapping down is a wasted request, so prefer to select
  once per mount and only *upgrade*.

### 10.2 The URL rewrite, ported

```ts
export function urlFor(fullDownloadUrl: string, variant: (typeof LADDER)[number]): string | null {
  if (!fullDownloadUrl) return null;
  if (variant.suffix === '') return null;                    // caller already holds it

  const nameStart = fullDownloadUrl.indexOf('/o/');
  if (nameStart < 0) return null;
  const nameFrom = nameStart + 3;
  const q = fullDownloadUrl.indexOf('?', nameFrom);
  const nameTo = q < 0 ? fullDownloadUrl.length : q;
  const encodedName = fullDownloadUrl.slice(nameFrom, nameTo);
  if (!encodedName) return null;

  const lastSep = encodedName.toLowerCase().lastIndexOf('%2f');
  const objectId = lastSep < 0 ? encodedName : encodedName.slice(lastSep + 3);
  if (!objectId.startsWith(SCHEME_MARKER)) return null;      // pre-ladder or GIF
  const stem = objectId.includes('.') ? objectId.slice(0, objectId.lastIndexOf('.')) : objectId;
  if (LADDER.some(v => v.suffix && stem.endsWith(v.suffix))) return null;  // already a rung

  const dot = encodedName.lastIndexOf('.');
  const sep = encodedName.lastIndexOf('/');
  const rewritten = (dot <= sep || dot <= 0)
    ? encodedName + variant.suffix
    : encodedName.slice(0, dot) + variant.suffix + encodedName.slice(dot);

  return fullDownloadUrl.slice(0, nameFrom) + rewritten + '?alt=media';   // token dropped
}
```

Port the tests in `test/image_compression_test.dart:126-205` verbatim — especially the
`my_s.appspot.com` / `token=a_s` case and the "adds the media query to a URL that had none"
case.

### 10.3 `srcset` can express this, but only with care

The temptation is `<img srcset="…_s.webp 240w, …_m.webp 480w, …webp 1280w">`. That is
*nearly* right, because `w` descriptors are the rungs' short edges and the browser compares
them against `sizes × dpr`. But the app's rule keys on `max(boxW, boxH)`, and the browser's
keys on **width only**. For a portrait `cover` box — a 118x138 card, a 190x150 strip item —
the browser would under-select.

The fix that keeps `srcset` usable: set `sizes` to the box's **longer** CSS edge, not its
width.

```html
<!-- a 118 x 138 cover card -->
<img
  src={fullUrl}
  srcSet={`${sUrl} 240w, ${mUrl} 480w, ${fullUrl} 1280w`}
  sizes="138px"                         {/* longer edge, not the width */}
  width={118} height={138}
  style={{ objectFit: 'cover' }}
  loading="lazy" decoding="async"
/>
```

Two caveats: the browser is allowed to pick a *larger* candidate than needed (it is a hint,
not a rule), and it will not downgrade once a larger one is cached. Where the byte budget
matters more than declarativeness — a long marketplace list on a Saudi mobile connection,
which is what the whole ladder exists for — compute the rung yourself and emit a single
`src`. That is also the only way to reproduce the app's exact behaviour.

Always keep `src={fullUrl}` as the fallback candidate, because for a pre-ladder or GIF
object `urlFor` returns `null` for both rungs and the only candidate that exists is the
original.

### 10.4 `next/image` — allowed by the config, but pass `unoptimized`

`webapp/next.config.ts` **already declares** the hosts, so `next/image` will accept these
URLs as of the current tree:

```ts
images: { remotePatterns: [
  { protocol: 'https', hostname: 'firebasestorage.googleapis.com' },
  { protocol: 'https', hostname: '*.firebasestorage.app' },
  { protocol: 'https', hostname: 'storage.googleapis.com' },
]}
```

Use it for layout ergonomics (`fill`, `sizes`, aspect-ratio boxes) if you like, but pass
`unoptimized` and supply the rung URL yourself, for three reasons:

- `/_next/image` **re-encodes on the server**. The entire point of this pipeline is that the
  resizing already happened, once, on the uploader's device. Re-optimising is a second
  encode, a per-request cost, and a Vercel image-transformation bill for objects that are
  already 8–30 KB.
- It replaces the `Cache-Control: public, max-age=31536000, immutable` the objects were
  written with (`firebase_storage.dart:183`) with its own — throwing away the header that
  makes the browser's HTTP cache do `ImageDiskCache`'s job (§10.5).
- The optimizer resizes on **width** only, which is the wrong axis for this ladder (§10.3).

**Host shapes matter to `urlFor`.** Two of the three declared hosts are safe, one is not:

| Host | URL shape | `urlFor` behaviour |
| --- | --- | --- |
| `firebasestorage.googleapis.com` | `…/v0/b/{bucket}/o/{encodedName}?alt=media&token=…` | works — this is what `getDownloadURL()` returns and what every URL in Firestore looks like today |
| `{bucket}.firebasestorage.app` | same `/o/{encodedName}` REST shape | works — the `/o/` scan is host-agnostic (`image_variants.dart:188`) |
| `storage.googleapis.com` | `…/{bucket}/{objectPath}` — **no `/o/` segment** | **declines** (returns `null`) → always serves full size |

So do not "normalise" stored URLs onto `storage.googleapis.com`: it silently disables the
entire ladder. If a future migration needs that host, port `urlFor` to recognise it first,
in both the Dart and the TypeScript, and add a test mirroring
`image_compression_test.dart:187-194`.

### 10.5 `ImageDiskCache` has no direct equivalent, and does not need one

`flutter_cache_manager` exists because Flutter's `NetworkImage` caches **only in memory**,
which is emptied on every cold start (`image_disk_cache.dart:8-16`: "On a project whose
billing is closed and whose bucket already answers 402, repeat egress is the single most
expensive thing the client can do").

A browser already has a persistent HTTP cache, and the objects carry
`Cache-Control: public, max-age=31536000, immutable`, so a repeat visit is a cache hit with
no revalidation. **Do not build a `CacheStorage` layer for this by default.** If you do want
an offline-capable PWA later, the equivalent knobs are:

| Flutter | Web |
| --- | --- |
| `maxNrOfCacheObjects: 800` | a `CacheStorage` LRU you evict yourself; there is no built-in count cap |
| `stalePeriod: 90 days` | irrelevant for correctness (object ids are never reused) — an eviction policy only |
| `CachedNetworkImageProvider` | plain `<img src>` |

One real difference: the phone cache is keyed by URL, and `urlFor` produces a **tokenless**
URL while the full-size URL from Firestore carries `&token=…`. So the full-size object is
cached under a *different* key than a hypothetical tokenless fetch of the same bytes. Keep
using the URL exactly as `urlFor` / Firestore hands it to you, on both platforms, or you
will double-store.

### 10.6 Layout shift — the thing this pipeline does not give you

There are **no stored dimensions** (§9.6). On the phone that is invisible because every box
is fixed. In a browser it is a CLS problem. Options, in the order I would try them:

1. **Keep fixed boxes**, as the app does — every `RemoteImage` call site in §1.2 has a
   concrete size or a `LayoutBuilder` inside a fixed-aspect grid cell. Give the `<img>` an
   `aspect-ratio` and `object-fit: cover`. This is the faithful port and needs no new data.
2. If intrinsic sizing is genuinely wanted, **add width/height to the upload path** — the
   uploader already measures the source (`_sourcePixelSize`) and already knows the output
   short edge (`edgeBound`), so it could persist `{w, h}` alongside the URL at no extra cost.
   That is a backend change affecting the Flutter app too, and it is not in the code today.

### 10.7 Uploading from a browser

`putFile(File)` is Android/iOS-only. The web SDK path is `uploadBytes(ref, blob, metadata)`.
Everything else about §2.1 ports directly, but three pieces have no drop-in equivalent:

**(a) Compression.** `flutter_image_compress` does not exist on the web. The equivalent:

```ts
async function encodeRung(file: Blob, srcW: number, srcH: number, v: Rung) {
  const bound = edgeBound(srcW, srcH, v);      // the OUTPUT's short edge — see §10.8
  const scale = bound / Math.min(srcW, srcH);  // <= 1, never upscales
  const w = Math.round(srcW * scale), h = Math.round(srcH * scale);

  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const canvas = new OffscreenCanvas(w, h);
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  // Dart quality is 0-100; canvas quality is 0-1.
  return canvas.convertToBlob({ type: 'image/webp', quality: v.quality / 100 });
}
```

Differences to accept: the byte sizes will not match the phone's exactly (different libwebp
settings, different resampling), and `OffscreenCanvas` + `convertToBlob` needs a fallback to
a detached `<canvas>` + `toBlob` on older Safari. Do the work in a Worker — a 12 MP
`drawImage` on the main thread will jank the page.

**(b) EXIF.** `keepExif: false` (`firebase_storage.dart:271`) is a **privacy promise the
policy makes in Arabic** (`privacy_policy.dart` §3: GPS coordinates are stripped). A canvas
re-encode drops all metadata for free, so the promise holds — **but** it also drops the
orientation tag, which is why `imageOrientation: 'from-image'` above is not optional. Test
with a portrait photo shot on an iPhone.

**(c) Header-only measurement.** `ui.ImageDescriptor.encoded` reads dimensions without
decoding. The nearest web equivalents all decode: `createImageBitmap` (full decode) or
`new Image(); img.decode()`. Since you are about to decode anyway for the canvas, measure
from the single `ImageBitmap` you already created and reuse it for all three rungs — one
decode, three draws. That is *better* than the phone, which re-reads the file per rung.

**(d) CORS.** `webapp/README.md` already flags this: the bucket needs a CORS rule for the
deployed origin. Precisely: plain `<img src>` rendering needs **no** CORS, but
`uploadBytes`, any `fetch` of an object, and anything that touches a canvas from a remote
image do. Configure `responseHeader: ['Content-Type', 'Content-Range', 'Accept-Ranges',
'x-goog-*']` and `method: ['GET','PUT','POST','HEAD']` for the Vercel origin.

**(e) HEIC.** An iPhone `<input type="file" accept="image/*">` can hand you a `.heic`.
`createImageBitmap` will reject it in Chrome and Firefox. On the phone this is already a
known degradation (`_sourcePixelSize`'s catch mentions "a HEIC on an Android build whose
Skia has no HEIF decoder"), and the fallback there is `_asIs` — upload the original.
On the web, uploading an unrecognised HEIC produces an object no browser can render, which
is **worse** than the phone's outcome. Either ship a wasm HEIC decoder or refuse the pick
with a clear Arabic message.

### 10.8 `edgeBound` must be ported exactly, even though the web does not need its trick

`image_variants.dart:235-256`:

```dart
static int edgeBound(ui.Size? sourceSize, ImageVariant variant) {
  if (sourceSize == null) return variant.shortEdge;
  final double sourceShort = min(w, h), sourceLong = max(w, h);
  if (sourceShort <= 0 || sourceLong <= 0) return variant.shortEdge;
  final double longEdgeBudget = variant.longEdge * sourceShort / sourceLong;
  final double bound = min(min(variant.shortEdge.toDouble(), longEdgeBudget), sourceShort);
  return max(1, bound.round());
}
```

The doc comment explains why a *single* number is handed to the compressor as both
`minWidth` and `minHeight`: `flutter_image_compress` scales by
`max(1, min(width / minWidth, height / minHeight))`, so one number `b` pins the **shorter**
edge to `b`. And "the Android side swaps `minWidth` and `minHeight` when the source carries
a 90 or 270 degree EXIF rotation, and a pair of unequal values would then mean the opposite
of what was intended. Equal values are immune to the swap."

On the web you compute `w` and `h` directly, so the swap hazard is gone — **but the returned
number is still the contract**: it is the output's actual short edge, and the long-edge cap
is expressed by lowering it. Port the arithmetic, not the trick. Verified outputs:

| Source | Variant | `edgeBound` | Output |
| --- | --- | --- | --- |
| 4032 x 3024 | full | 1280 | 1707 x 1280 |
| 3024 x 4032 | full | 1280 | 1280 x 1707 |
| 4000 x 1000 | full | **480** | 1920 x 480 (long-edge capped) |
| 4000 x 1000 | medium | **180** | 720 x 180 |
| 4000 x 1000 | small | **90** | 360 x 90 |
| 800 x 600 | full | 600 | 800 x 600 (**never upscaled**) |
| 120 x 90 | full | 90 | 120 x 90 |
| unknown size | any | `variant.shortEdge` | short edge only, no long-edge cap |
| 20000 x 1 | full | 1 | clamped to ≥ 1 |

(`test/image_compression_test.dart:25-67`.)

### 10.9 GIFs

`kMaxAdImages` photos on a sponsored ad may include animated GIFs, and the form says so:
`اختياري — حتى 4 صور، ويمكن إضافة صور GIF متحركة (حتى 8 ميجا)`. A GIF is uploaded verbatim,
under an **unmarked** object id, and every renderer serves the full file. A web port must:

- detect GIF **before** the canvas path (canvas would flatten it to frame 1 — exactly the
  bug the comment at `firebase_storage.dart:93-100` describes);
- enforce the 8 MiB check client-side, since a 9 MiB upload is refused by
  `storage.rules` after the bytes have already gone up;
- not attempt `urlFor` on it (the code already declines, because there is no `t2_`).

### 10.10 Reduced motion

`reduceMotion(context)` is `MediaQuery.disableAnimationsOf(context)`. The browser equivalent
is `@media (prefers-reduced-motion: reduce)`. Under it: no cross-fade on image arrival
(§7.1) and a **static** skeleton box with no shimmer sweep (§7.2). Both are already
conditional in the Dart, so both must be conditional in CSS.

### 10.11 Things with no browser equivalent at all

| Flutter | Web | What to do |
| --- | --- | --- |
| `ImagePicker().pickImage(source: ImageSource.camera)` | `<input capture="environment">` on mobile Safari/Chrome; **nothing** on desktop | keep the two-option sheet on touch devices, collapse to one "choose file" on desktop. Note `next.config.ts` now sends `Permissions-Policy: camera=()`, which blocks `getUserMedia` — so an **in-page** camera preview is off the table; the `capture` attribute hands off to the OS camera app and is not gated by that header (see §11.11) |
| `pickMultiImage()` | `<input multiple>` | direct equivalent; still `.take(remaining)` |
| `ResizeImage` decode budget (§3.5) | none — the browser decodes at native size | rely on the rung being close to the paint size; that is what makes §10.1 matter more on the web than on the phone |
| `ImageDescriptor.encoded` header-only read | none | see §10.7(c) |
| `ImmutableBuffer` / `dart:io File` | `Blob` / `File` from the input | — |
| `FirebaseStorage.ref(path).getData(8MB)` for the moderator's document | `getBytes(ref, 8*1024*1024)` in the JS SDK | needs CORS **and** an authenticated moderator session; render via `URL.createObjectURL(blob)` and **revoke** it on unmount |
| `flutter_cache_manager` | HTTP cache | §10.5 |

### 10.12 Fallback rendering, exactly

`RemoteImage._fallback()` (`remote_image.dart:37-57`):

- `fallbackAsset != null` → `Image.asset(asset, width, height, fit)`. The five assets in
  use: `assets/images/const.png` (contractor), `assets/images/owner1.png` (customer),
  `assets/images/default.png` (generic avatar).
- otherwise a `Container(width, height)` filled with `backgroundColor ?? MyStyles.c1`
  (`#BBDEC0`), centring an `Icon(fallbackIcon ?? Icons.image_not_supported_outlined)` at
  **`min(width, height) * 0.3`** in `MyStyles.c2` at 60% alpha = `rgba(48, 101, 67, 0.6)`.

The icon set actually passed at call sites: `Icons.person` (avatars),
`Icons.image_outlined`, `Icons.construction`, `Icons.sell_outlined`,
`Icons.collections_bookmark_outlined`, `Icons.campaign_outlined`,
`Icons.photo_library_outlined`, `Icons.image_not_supported_outlined`.

Colour reference for the whole area:

| Token | Value |
| --- | --- |
| `MyStyles.c1` / `AppTheme.tint` | `rgb(187, 222, 192)` = `#BBDEC0` |
| `MyStyles.c2` / `AppTheme.accent` | `rgb(48, 101, 67)` = `#306543` |
| skeleton fill | `rgba(187, 222, 192, 0.45)` |
| skeleton sweep | `rgba(255, 255, 255, 0.65)` |
| fallback glyph | `rgba(48, 101, 67, 0.6)` |
| `Colors.grey.shade200` (good card, portfolio) | `#EEEEEE` |
| `Colors.grey.shade300` (good header) | `#E0E0E0` |
| `Colors.grey.shade100` (moderator doc box) | `#F5F5F5` |
| viewer ground / scrims | `#000000`, `Colors.black54` = `rgba(0,0,0,0.54)` |
| `AppTheme.textFaint` | `rgba(0, 0, 0, 0.38)` |

---

## 11. Open questions — not verified in code

1. **Is `storage.rules` actually deployed?** The file's own header (`:9-13`) says "Until now
   there was no `storage.rules` in the repository, meaning the bucket runs whatever is in the
   console. Since the app uploads successfully without authenticating, that is almost
   certainly a fully open bucket." Whether `firebase deploy --only storage` has since been
   run against `mokawlon-2c4da` is not knowable from the repo. If it has **not**, the console
   rules govern and the tokenless-derivation scheme's safety rests on an unverified premise.
2. **Is billing actually closed?** `image_disk_cache.dart:14-16` and
   `profile_sub_pages.dart:409-410` both say the bucket "answers 402" / "Storage answers 402
   today". If that is still true, *every* image in a web rebuild will fail and only the
   fallback path will ever render. I could not verify the project's current billing state.
3. **The measured byte figures** — "~8 KB" for an avatar, "~30 KB" for a card, "~250 KB" for
   a full-size photo (`remote_image.dart:10-11`, `image_disk_cache.dart:29-31`) — are
   comments, not measurements I reproduced.
4. **Actual bucket contents.** The proportion of live objects that are `t2_`-marked versus
   pre-ladder or `t1_` is unknown; it determines how often a web client will fall back to
   full-size. There is no migration script in the repo.
5. **`RemoteAvatar` at 44.r** (`each_worker_page.dart:454`) is the single avatar the `small`
   rung's doc comment excludes ("every avatar in the app bar one", `image_variants.dart:80-81`).
   I confirmed the arithmetic (88 logical x 3 = 264 > 240 → medium) but not that this was the
   avatar the comment meant.
6. **Whether any production document holds a non-Firebase image URL.** `IdeaPhoto.idFor`
   guards for it (`idea_model.dart:105-108`: "there are none in production, but a test or a
   hand-edited document can produce one") and `urlFor` declines on it, but I did not read the
   data.
7. **`profile_sheets.dart:877`'s 78.r inspiration thumb** lands on exactly 234 device pixels
   at DPR 3, three pixels under the `small` boundary. That is a coincidence of the design
   size, not something the code asserts; on a 420-wide phone it crosses into `medium`.
8. **Whether the two moderator uids in `storage.rules:56-57` still match**
   `Moderators.phones` in `lib/data.dart`. The rules file demands the three lists stay in
   sync; I read the rules and `firestore.rules`, not `lib/data.dart`.
9. **GIF detection is by file extension only** (`firebase_storage.dart:101`), not by magic
   bytes. A GIF picked with a `.jpg` name would be run through the compressor and flattened.
   Whether that happens in practice is unknown.
10. **Vercel/Next.js specifics** in §10.4 (transformation billing, optimizer behaviour) are
    platform knowledge, not repository facts. The `remotePatterns` and header blocks quoted
    there **are** repository facts, read from `webapp/next.config.ts` as it stands.
11. **Whether `Permissions-Policy: camera=()` affects `<input capture>`.** I am confident it
    blocks `getUserMedia`; browsers today hand `capture` off to the OS camera app and do not
    gate it on that header, but I did not test it against a real device. If the chat photo
    flow ships a camera option, verify on iOS Safari and Android Chrome before trusting it.
12. **`*.firebasestorage.app` URLs are not present in the code I read.** Every URL the
    Flutter app produces comes from `getDownloadURL()` against
    `firebasestorage.googleapis.com`. The newer host is declared in `next.config.ts` but I
    found no document or code path that emits one; the `urlFor` compatibility claim in §10.4
    is reasoning about the REST shape, not an observation.
