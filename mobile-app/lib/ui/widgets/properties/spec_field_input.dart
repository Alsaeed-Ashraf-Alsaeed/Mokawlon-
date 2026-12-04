// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/catalogue/spec_field.dart' show kOtherOption, kOtherTextMax, otherAnswer, otherText, isOtherAnswer, withoutOtherForbidden;
import '../../../data/form_number_text.dart';
import '../../../data/text_cut.dart' show cutText;
import '../../../data/properties/property_schema.dart';
import '../../../styles/app_theme.dart';
import '../marketplace/form_number_formatter.dart';

/// A choice question this long is drawn with a search box above its chips (B6, the project form's long lists: «نوع النظام» has
/// nineteen choices, «نوع العطل» sixteen, «نوع العمل» fifteen). Shorter questions stay as they were.
const int kSearchableChoices = 15;

/// Whether [text], as an integer box holds it, has a DIGIT after its point («4500.5», «.5», and «4500.0», «4.000», «10.000»): not «4500» and not «4500.», a bare point. A seller who writes thousands
/// with a dot («10.000 ساعة», «18.000» BTU) means ten thousand, so what the box holds is NAMED and never read as 10, whether the digits after the point are zeros or not (R54; the count boxes of
/// the goods form follow the same rule, `decimalPlacesOf(text) > 0`). The box's text is only digits and at most one point (its formatter), so this is the point not being the last character.
bool _holdsAFraction(String text) {
  final String t = text.trim();
  final int dot = t.indexOf('.');
  return dot >= 0 && dot < t.length - 1 && num.tryParse(t) != null;
}

/// The box under «أخرى»: takes out, as it is typed or pasted, the characters the server refuses in a written answer ([withoutOtherForbidden]: the control characters, TAB and the newline included,
/// and the bidi and zero-width marks), and stops at [kOtherTextMax] in the SERVER's unit, UTF-16 units (`String.length`), never inside a letter and its marks or half an emoji ([cutText]).
/// A text field's own `maxLength` counts what a reader sees as one letter instead, so 100 emoji (200 units) or 70 letters with a damma (140) passed the box and were refused by the check and
/// the server.
class OtherTextFormatter extends TextInputFormatter {
  const OtherTextFormatter();

  static String _clean(String text) => cutText(withoutOtherForbidden(text), kOtherTextMax);

  /// [text] read as the old value with its caret or selection replaced by an insertion, when it is one and it does not fit: what was around the selection, cleaned, and the insertion,
  /// cleaned and cut to the room left. Null when [text] is not such an insertion, or it fits (the ordinary path takes it).
  static TextEditingValue? _cutTheInsertion(TextEditingValue oldValue, String text) {
    final TextSelection was = oldValue.selection;
    if (!was.isValid) return null;
    final String old = oldValue.text;
    final String before = old.substring(0, was.start), after = old.substring(was.end);
    if (text.length < before.length + after.length || !text.startsWith(before) || !text.endsWith(after)) return null;
    final String cleanBefore = withoutOtherForbidden(before), cleanAfter = withoutOtherForbidden(after);
    final String insertion = withoutOtherForbidden(text.substring(before.length, text.length - after.length));
    final int room = kOtherTextMax - cleanBefore.length - cleanAfter.length;
    if (room < 0 || insertion.length <= room) return null;
    final String fit = cutText(insertion, room);
    return TextEditingValue(text: '$cleanBefore$fit$cleanAfter', selection: TextSelection.collapsed(offset: cleanBefore.length + fit.length));
  }

  @override
  TextEditingValue formatEditUpdate(TextEditingValue oldValue, TextEditingValue newValue) {
    final String text = newValue.text;
    // A BOX ALREADY AT THE CAP THAT IS TYPED INTO KEEPS WHAT IT HOLDS (Flutter's own `LengthLimitingTextInputFormatter` rule). Cutting the new text from its end instead dropped the
    // LAST letter of a full box when a letter was typed in the middle, so what was sent no longer ended with what the seller wrote last. A paste that overflows a box that is NOT full
    // still falls through to the cut below, which stops at the cap and never inside a letter or an emoji.
    // Only for a CARET, as Flutter's rule: a selection that is pasted over is replaced, below.
    if (oldValue.text.length >= kOtherTextMax && oldValue.selection.isCollapsed && withoutOtherForbidden(text).length > kOtherTextMax) return oldValue;
    // WHAT WAS TYPED OR PASTED IS WHAT IS CUT, never what the box already held (the pre-push review's S1): a paste over a selection, or a letter typed into a box one unit short of
    // full, cut the new text from its END, so the box's own last letters went to make room for it. The old text around the caret or the selection is kept whole, and the inserted
    // part is cut to the room left, never inside a letter or an emoji.
    final TextEditingValue? inserted = _cutTheInsertion(oldValue, text);
    if (inserted != null) return inserted;
    final String clean = _clean(text);
    if (clean == text) return newValue;
    // The caret stays after the same letters: what lay before it, cleaned the same way.
    int caret(int offset) => offset < 0 || offset > text.length ? clean.length : _clean(text.substring(0, offset)).length.clamp(0, clean.length);
    return TextEditingValue(
      text: clean,
      selection: TextSelection(baseOffset: caret(newValue.selection.baseOffset), extentOffset: caret(newValue.selection.extentOffset)),
    );
  }
}

/// What the search box compares, on both sides: Arabic letters that people type either way are made one (أ إ آ → ا, ة → ه,
/// ى → ي, ؤ → و, ئ → ي), the short vowels and the tatweel go, and spaces are folded.
String searchFold(String text) => text
    .replaceAll(RegExp('[\u064B-\u0652\u0640]'), '')
    .replaceAll(RegExp('[أإآ]'), 'ا')
    .replaceAll('ة', 'ه')
    .replaceAll('ى', 'ي')
    .replaceAll('ؤ', 'و')
    .replaceAll('ئ', 'ي')
    .replaceAll(RegExp(r'\s+'), ' ')
    .trim()
    .toLowerCase();

/// Whether [option] answers the search [query]: every word of the query is in it, after [searchFold]. An empty query
/// matches everything.
bool choiceMatches(String option, String query) {
  final String o = searchFold(option);
  return searchFold(query).split(' ').where((String w) => w.isNotEmpty).every(o.contains);
}

/// One generated question from the property catalogue.
///
/// The form's third step is nothing but a column of these, one per
/// [SpecField] in `fieldsFor(type, offer)` — which is the whole point of the
/// catalogue: forty types, one input widget per *kind* of answer rather than
/// one form per type.
///
/// Writes into the shared `specs` map via [onChanged]; never holds the value
/// itself, so the parent `PageView` can dispose and rebuild this page without
/// losing an answer (the documented PageView trap).
class SpecFieldInput extends StatefulWidget {
  const SpecFieldInput({
    super.key,
    required this.field,
    required this.value,
    required this.onChanged,
    this.enabled = true,
    this.allowOther = false,
    this.optional = false,
    this.sendsFraction = false,
    this.alreadyMarked = false,
  });

  final SpecField field;
  final dynamic value;
  final ValueChanged<dynamic> onChanged;
  final bool enabled;

  /// Every question answered or not as the customer likes, whatever the catalogue says: a «مطلوب» ad states what
  /// matters to a seeker and requires nothing (`validateSpecs`), so it draws no «*», and a tapped chosen chip clears.
  final bool optional;

  /// Adds «أخرى» as the last choice of a choice or multi-choice question, with a box to say what it is
  /// (owner, 10 Nov 2026: "add other with every select"). The property and project forms pass true; the
  /// marketplace form does not, and its questions are unchanged.
  final bool allowOther;

  /// Whether the form REFUSES what the box names, so the box keeps what it cannot read and says so under itself (goods IN-4 R66, which owns the word «refuses»: the goods form passes true).
  ///
  /// False is the box as it always was, byte for byte, in the property, project and request forms: a comma, a thousands mark or a space between digits is dropped at the key («4,5» is 45), a second
  /// point is refused («1.2.3» is 1.23), a third decimal of a «ريال» question is read as the number («10.000» is 10), and an INTEGER question's fraction («4500.5», and «4500.0», «4.000» too: R54) is
  /// kept with the sentence «{السؤال}: أدخل رقمًا صحيحًا بلا كسور» under the box and answered `null`.
  ///
  /// True: the box answers the number when it can read the text (a clean grouping is read: «10,000» is 10000), a DOUBLE for a fraction in an integer question, and the RAW trimmed text when it names what
  /// it cannot read («4,5», «1.2.3», «10.000» in a «ريال» question, «2.500» in a measure question: [readFormNumber]), so the form's gate can refuse it by name and nothing is ever sent as a different
  /// number. It also says its own sentence ([numberBoxSentence]) under every kind of number box, not only the integer one. Property and project move to true when their lanes move the whole-number
  /// check into the shared [validateSpecField] and add the third-decimal one (PROP-NUM). A value with no digit after its point («4500», «4500.») is answered as the int 4500 either way.
  final bool sendsFraction;

  /// The form already says something under this question (a mark of its gate): the box does not say its own sentence beside it, so there is one sentence under a question, never two.
  final bool alreadyMarked;

  @override
  State<SpecFieldInput> createState() => _SpecFieldInputState();
}

class _SpecFieldInputState extends State<SpecFieldInput> {
  TextEditingController? _controller;

  /// Whether this question must be answered here: the catalogue's word, unless the form asks nothing as required.
  bool get _required => widget.field.required && !widget.optional;

  /// The box under a chosen «أخرى». Made once, from what is stored, and never reset from outside while the
  /// customer types (a reset would move their cursor); the parent keeps the answer, this only edits it.
  late final TextEditingController _otherController =
      TextEditingController(text: _currentOtherText());

  /// What the search box over a long choice question holds ([kSearchableChoices]). The page's own state only: it filters
  /// what is drawn and never what is stored.
  final TextEditingController _search = TextEditingController();

  String _currentOtherText() {
    final dynamic v = widget.value;
    if (v is List) {
      for (final dynamic e in v) {
        if (isOtherAnswer(e)) return otherText(e);
      }
      return '';
    }
    return otherText(v);
  }

  @override
  void initState() {
    super.initState();
    if (widget.field.kind == SpecKind.integer ||
        widget.field.kind == SpecKind.decimal ||
        widget.field.kind == SpecKind.text) {
      _controller = TextEditingController(
        text: widget.value == null ? '' : '${widget.value}',
      );
    }
  }

  @override
  void dispose() {
    _controller?.dispose();
    _otherController.dispose();
    _search.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    switch (widget.field.kind) {
      case SpecKind.boolean:
        return _boolRow();
      case SpecKind.choice:
        return _choiceChips(multi: false);
      case SpecKind.multiChoice:
        return _choiceChips(multi: true);
      case SpecKind.integer:
      case SpecKind.decimal:
      case SpecKind.text:
        return _textInput();
    }
  }

  /// The question, and under it the field's hint when it has one ([SpecField.hint]): the label row first, the hint in
  /// the faint small type the form's own hints use (`_label` in `property_form_page.dart`).
  Widget _heading() {
    final String? hint = widget.field.hint;
    if (hint == null || hint.trim().isEmpty) return _label();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        _label(),
        SizedBox(height: 2.h),
        Text(
          hint,
          key: ValueKey<String>('spec-hint-${widget.field.key}'),
          textAlign: TextAlign.start,
          style: TextStyle(fontSize: 11.r, height: 1.5, color: AppTheme.textFaint),
        ),
      ],
    );
  }

  Widget _label() {
    return Row(
      children: <Widget>[
        Flexible(
          child: Text(
            widget.field.label,
            textAlign: TextAlign.start,
            style: TextStyle(
              fontSize: 13.r,
              color: Colors.black54,
              fontWeight: FontWeight.w600,
            ),
          ),
        ),
        if (_required)
          Text(
            ' *',
            style: TextStyle(fontSize: 13.r, color: const Color(0xFFB3261E)),
          ),
        if (widget.field.unit != null) ...<Widget>[
          SizedBox(width: 4.w),
          Text(
            '(${widget.field.unit})',
            style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint),
          ),
        ],
      ],
    );
  }

  /// A switch row: label on the start edge, switch on the end — the same
  /// shape the notification settings use.
  Widget _boolRow() {
    final bool value = widget.value == true;
    return Padding(
      padding: EdgeInsets.symmetric(vertical: 2.h),
      child: Row(
        children: <Widget>[
          Expanded(child: _heading()),
          Switch(
            value: value,
            activeThumbColor: AppTheme.accent,
            onChanged: widget.enabled
                ? (bool next) => widget.onChanged(next)
                : null,
          ),
        ],
      ),
    );
  }

  Widget _choiceChips({required bool multi}) {
    final List<String> selected = multi
        ? (widget.value is List
            ? (widget.value as List).whereType<String>().toList()
            : <String>[])
        : <String>[if (widget.value is String) widget.value as String];
    // The answers that are «أخرى», written or not: they are shown by one chip, not by a chip each.
    final bool otherPicked = widget.allowOther && selected.any(isOtherAnswer);
    // What the question offers: its options less the reserved «أخرى» (drawn last, with its box) and less each retired
    // one ([SpecField.retired]) — unless it is the stored answer, which stays on screen so it can be seen and changed.
    final List<String> offered = <String>[
      for (final String o in widget.field.options)
        if (!(widget.allowOther && o == kOtherOption) && (!widget.field.retired.contains(o) || selected.contains(o))) o,
    ];
    // A long question is searched: a chip shows while it matches, and always while it is chosen, so an answer never
    // disappears from under the customer. «أخرى» always shows: it is where a choice that is not listed goes.
    // Counted as it always was (a listed «أخرى» included), less the retired options it no longer draws.
    final bool searchable = widget.field.options
            .where((String o) => !widget.field.retired.contains(o) || selected.contains(o))
            .length >=
        kSearchableChoices;
    final String query = searchable ? _search.text : '';
    bool shown(String option) => selected.contains(option) || choiceMatches(option, query);
    final bool none = searchable &&
        searchFold(query).isNotEmpty &&
        !offered.any((String o) => choiceMatches(o, query));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        _heading(),
        SizedBox(height: 8.h),
        if (searchable) ...<Widget>[
          _searchBox(),
          SizedBox(height: 8.h),
        ],
        if (none) ...<Widget>[
          Text(
            widget.allowOther ? 'لا يوجد خيار بهذا الاسم — اختر «أخرى» واكتبه' : 'لا يوجد خيار بهذا الاسم',
            key: const ValueKey<String>('spec-search-none'),
            style: TextStyle(fontSize: 12.r, color: AppTheme.textFaint),
          ),
          SizedBox(height: 8.h),
        ],
        Wrap(
          spacing: 8.w,
          runSpacing: 8.h,
          children: <Widget>[
            // A question that already lists a plain «أخرى» is drawn with the reserved one at the end instead,
            // so there is one «أخرى» chip, and it has the box.
            for (final String option in offered)
              if (shown(option))
              ChoiceChip(
                label: Text(option, style: TextStyle(fontSize: 12.r)),
                selected: selected.contains(option),
                selectedColor: AppTheme.tint,
                labelStyle: TextStyle(
                  fontSize: 12.r,
                  color: selected.contains(option)
                      ? AppTheme.accent
                      : AppTheme.textSecondary,
                  fontWeight: selected.contains(option)
                      ? FontWeight.bold
                      : FontWeight.normal,
                ),
                onSelected: !widget.enabled
                    ? null
                    : (bool picked) {
                        if (multi) {
                          final List<String> next = <String>[...selected];
                          picked ? next.add(option) : next.remove(option);
                          widget.onChanged(next);
                        } else {
                          // Tapping the selected chip clears an optional
                          // answer; a required one keeps it.
                          widget.onChanged(
                            picked
                                ? option
                                : (_required ? option : null),
                          );
                        }
                      },
              ),
            if (widget.allowOther) _otherChip(multi: multi, selected: selected, picked: otherPicked),
          ],
        ),
        if (otherPicked) ...<Widget>[
          SizedBox(height: 8.h),
          _otherBox(multi: multi, selected: selected),
        ],
      ],
    );
  }

  /// The search box over a long choice question: it narrows the chips as the customer types.
  Widget _searchBox() {
    return TextField(
      key: const ValueKey<String>('spec-search'),
      controller: _search,
      enabled: widget.enabled,
      maxLines: 1,
      textDirection: TextDirection.rtl,
      textAlign: TextAlign.right,
      style: TextStyle(fontSize: 14.r),
      onChanged: (_) => setState(() {}),
      decoration: InputDecoration(
        hintText: 'ابحث في الخيارات',
        hintStyle: TextStyle(fontSize: 13.r, color: AppTheme.textFaint),
        prefixIcon: Icon(Icons.search, size: 20.r, color: AppTheme.textFaint),
        isDense: true,
        filled: true,
        fillColor: Colors.white,
        contentPadding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 10.h),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14.r),
          borderSide: BorderSide(color: AppTheme.border),
        ),
      ),
    );
  }

  /// The «أخرى» chip. Picking it stores the bare answer until something is written (see [otherAnswer]).
  Widget _otherChip({required bool multi, required List<String> selected, required bool picked}) {
    return ChoiceChip(
      key: const ValueKey<String>('spec-other-chip'),
      label: Text(kOtherOption, style: TextStyle(fontSize: 12.r)),
      selected: picked,
      selectedColor: AppTheme.tint,
      labelStyle: TextStyle(
        fontSize: 12.r,
        color: picked ? AppTheme.accent : AppTheme.textSecondary,
        fontWeight: picked ? FontWeight.bold : FontWeight.normal,
      ),
      onSelected: !widget.enabled
          ? null
          : (bool on) {
              if (multi) {
                final List<String> next = <String>[...selected.where((String e) => !isOtherAnswer(e))];
                if (on) next.add(otherAnswer(_otherController.text));
                widget.onChanged(next);
              } else {
                widget.onChanged(on ? otherAnswer(_otherController.text) : (_required ? kOtherOption : null));
              }
            },
    );
  }

  /// The box under a chosen «أخرى», where the customer says what it is.
  Widget _otherBox({required bool multi, required List<String> selected}) {
    return TextField(
      key: const ValueKey<String>('spec-other-text'),
      controller: _otherController,
      enabled: widget.enabled,
      inputFormatters: const <TextInputFormatter>[OtherTextFormatter()],
      // NOT `maxLines: 1`: a text field of one line gets Flutter's own `singleLineFormatter` AHEAD of ours, which deletes a pasted newline without a space and joins two words into one before
      // [OtherTextFormatter] sees it (G4: «سطر أول\nسطر ثانٍ» became «سطر أولسطر ثانٍ»). Up to three lines is where 100 letters wrap on a phone; the keyboard stays a one-line text keyboard
      // whose key says «تم» and never inserts a newline, so a newline can only arrive by a paste, which the formatter turns into a space.
      minLines: 1,
      maxLines: 3,
      keyboardType: TextInputType.text,
      textInputAction: TextInputAction.done,
      textDirection: TextDirection.rtl,
      textAlign: TextAlign.right,
      style: TextStyle(fontSize: 14.r),
      decoration: InputDecoration(
        hintText: 'اكتب ما تقصده',
        hintStyle: TextStyle(fontSize: 13.r, color: AppTheme.textFaint),
        counterText: '',
        isDense: true,
        filled: true,
        fillColor: Colors.white,
        contentPadding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 12.h),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14.r),
          borderSide: BorderSide(color: AppTheme.border),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14.r),
          borderSide: BorderSide(color: AppTheme.border),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14.r),
          borderSide: BorderSide(color: AppTheme.accent),
        ),
      ),
      onChanged: (String raw) {
        final String answer = otherAnswer(raw);
        if (multi) {
          widget.onChanged(<String>[...selected.where((String e) => !isOtherAnswer(e)), answer]);
        } else {
          widget.onChanged(answer);
        }
      },
    );
  }

  /// The sentence under an integer box that holds a fraction, or nothing: the question, then what to do, in the house form of [validateSpecField]'s «{السؤال}: أدخل رقمًا صحيحًا». It reads
  /// the box itself, so it is there from the first frame for a stored fraction and goes the moment the fraction does, whoever rebuilds the page.
  Widget _wholeNumberSentence() {
    final TextEditingController controller = _controller!;
    return ListenableBuilder(
      listenable: controller,
      builder: (BuildContext context, Widget? _) {
        if (!_holdsAFraction(controller.text)) return const SizedBox.shrink();
        return Padding(
          padding: EdgeInsets.only(top: 4.h),
          child: Text(
            '${widget.field.label}: أدخل رقمًا صحيحًا بلا كسور',
            key: ValueKey<String>('spec-whole-${widget.field.key}'),
            textAlign: TextAlign.start,
            style: TextStyle(fontSize: 11.5.r, height: 1.5, color: const Color(0xFFB3261E)),
          ),
        );
      },
    );
  }

  /// The sentence under a number box that KEEPS what it cannot read ([SpecFieldInput.sendsFraction]), or nothing: the reader's one problem for what the box holds ([readFormNumber]), in the order
  /// the reader says it (a mark, a second point, then what the kind adds). IN-3's fraction sentence keeps its key, `spec-whole-{key}`; the new ones are `spec-marks-{key}`. Like
  /// [_wholeNumberSentence] it reads the controller itself, so it is there from the first frame for a stored text and goes the moment the text is mended, whoever rebuilds the page.
  Widget _numberSentence(NumberBoxKind kind) {
    final TextEditingController controller = _controller!;
    return ListenableBuilder(
      listenable: controller,
      builder: (BuildContext context, Widget? _) {
        final NumberTextProblem? problem = readFormNumber(controller.text, kind).problem;
        if (problem == null) return const SizedBox.shrink();
        final bool fraction = problem == NumberTextProblem.fraction;
        final String? words = fraction ? '${widget.field.label}: أدخل رقمًا صحيحًا بلا كسور' : numberBoxSentence(problem, kind, label: widget.field.label);
        if (words == null) return const SizedBox.shrink();
        return Padding(
          padding: EdgeInsets.only(top: 4.h),
          child: Text(
            words,
            key: ValueKey<String>('${fraction ? 'spec-whole-' : 'spec-marks-'}${widget.field.key}'),
            textAlign: TextAlign.start,
            style: TextStyle(fontSize: 11.5.r, height: 1.5, color: const Color(0xFFB3261E)),
          ),
        );
      },
    );
  }

  /// What a number box that keeps what it cannot read ([SpecFieldInput.sendsFraction]) answers for [text], already trimmed and not empty: the number when [readFormNumber] reads it (the int for a whole
  /// value in an integer question), the double for an integer question's fraction, and the raw text for anything the reader names, so the form's gate refuses it by name and it is never sent as a number.
  dynamic _keptAnswer(String text, NumberBoxKind kind) {
    final FormNumberReading r = readFormNumber(text, kind);
    final num? value = r.value;
    if (r.problem == null) {
      if (value == null || !value.isFinite) return null;
      return widget.field.kind == SpecKind.integer ? value.truncate() : value;
    }
    return r.problem == NumberTextProblem.fraction ? value : text;
  }

  Widget _textInput() {
    final bool numeric = widget.field.kind != SpecKind.text;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        _heading(),
        SizedBox(height: 8.h),
        TextField(
          controller: _controller,
          enabled: widget.enabled,
          // A number box is bounded by its formatter below (twelve characters in the box's own reading), a text box by Flutter's own count.
          maxLength: numeric ? null : 120,
          maxLines: 1,
          keyboardType: numeric
              ? TextInputType.numberWithOptions(
                  decimal: widget.field.kind == SpecKind.decimal)
              : TextInputType.text,
          // A number is READ the way it is meant, never filtered: the digits of every script as 0-9 and «٫» as the point, so «4500٫5» is 4500.5 and not 45005. The filter that was here dropped «٫» and
          // every Arabic-Indic and Persian digit WITHOUT A WORD and the next digit landed after the gap. Spaces go first (a pasted «4 500»); a second point, a 4th decimal and a 13th character are refused.
          // A form that refuses what the box names (goods) gets the box that KEEPS what it cannot read (marks, spaces, a second point) and names it; every other form gets the box as it was.
          inputFormatters: !numeric
              ? null
              : widget.sendsFraction
                  ? <TextInputFormatter>[FormNumberFormatter(places: 3, maxLength: 12, keepsMarks: true)]
                  : <TextInputFormatter>[
                      FilteringTextInputFormatter.deny(RegExp(r'\s')),
                      FormNumberFormatter(places: 3, maxLength: 12),
                    ],
          textDirection: numeric ? TextDirection.ltr : TextDirection.rtl,
          textAlign: numeric ? TextAlign.left : TextAlign.right,
          style: TextStyle(fontSize: 14.r),
          decoration: InputDecoration(
            counterText: '',
            isDense: true,
            filled: true,
            fillColor: Colors.white,
            contentPadding:
                EdgeInsets.symmetric(horizontal: 12.w, vertical: 12.h),
            border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14.r),
              borderSide: BorderSide(color: AppTheme.border),
            ),
            enabledBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14.r),
              borderSide: BorderSide(color: AppTheme.border),
            ),
            focusedBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14.r),
              borderSide: BorderSide(color: AppTheme.accent),
            ),
          ),
          onChanged: (String raw) {
            final String text = raw.trim();
            if (text.isEmpty) {
              widget.onChanged(null);
            } else if (numeric && widget.sendsFraction) {
              widget.onChanged(_keptAnswer(text, specNumberKind(widget.field)!));
            } else if (widget.field.kind == SpecKind.integer) {
              final num? n = num.tryParse(text);
              if (n == null || !n.isFinite) {
                widget.onChanged(null);
              } else if (_holdsAFraction(text)) {
                // A digit after the point (R54: «4500.0», «4.000», «10.000» too) in a form that does not refuse what the box names: null, as it always was. Never the int 4 or 10. (A form that does, `sendsFraction`,
                // is answered above by [_keptAnswer]: the DOUBLE, so its gate can refuse it.)
                widget.onChanged(null);
              } else {
                // A whole number, «4500.» (a bare point) too, is the int 4500, so it is written 4500 and never 4500.0.
                widget.onChanged(n.truncate());
              }
            } else if (widget.field.kind == SpecKind.decimal) {
              widget.onChanged(num.tryParse(text));
            } else {
              widget.onChanged(text);
            }
          },
        ),
        // The sentence is always a later child of the same column, so the box keeps its place in the tree (and its editing state and keyboard) when the sentence comes and goes.
        if (numeric && widget.sendsFraction && !widget.alreadyMarked)
          _numberSentence(specNumberKind(widget.field)!)
        else if (widget.field.kind == SpecKind.integer && !widget.sendsFraction && !widget.alreadyMarked)
          _wholeNumberSentence(),
      ],
    );
  }
}
