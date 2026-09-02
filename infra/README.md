# infra

Configuration that lives outside both front ends because it belongs to the
Firebase project itself.

## storage-cors.json

Cloud Storage has no CORS policy today: the phone app never needed one, so none
was ever set. Until this is applied, a browser cannot load a profile photo, a
site photo or an idea image from `gs://mokawlon-2c4da.appspot.com`, and it
cannot upload one either.

Apply it with:

```bash
gsutil cors set infra/storage-cors.json gs://mokawlon-2c4da.appspot.com
gsutil cors get gs://mokawlon-2c4da.appspot.com   # verify
```

The origin list is deliberately explicit rather than `*`. Signed upload URLs and
authenticated reads pass through this bucket, and a wildcard would let any page
on the internet issue those requests with the visitor's credentials attached.

Add the production domain to `origin` before going live, and keep
`http://localhost:3000` only if local development against the real bucket is
wanted — it is the one entry worth removing for a locked-down production
project.
