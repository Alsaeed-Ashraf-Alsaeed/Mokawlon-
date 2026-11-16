// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/contractors_reads.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/idea_model.dart';
import 'package:real_state/data/models/project.dart';
import 'package:real_state/shared.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/widgets/profile/portfolio_tile.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';

/// The «more» button of a paged list, and what it says when the next page did not come (C4, and the ratings page before it).
const String kLoadMore = 'عرض المزيد';
const String kLoadMoreFailed = 'تعذر تحميل المزيد، حاول مرة أخرى';

/// The words of the profile's link to this page; the site says the same.
const String kAllWorksLink = 'عرض كل الأعمال';
const String kWorksUnreadable = 'تعذر تحميل الأعمال';

/// Every past work of one contractor, newest first (C4, fifteen a page): «عرض كل الأعمال» on the
/// profile, whose shelf holds the first twelve (C2's PORTFOLIO_PREVIEW). Before it a profile with
/// 23 works said «(12)» and showed twelve, with no way to the rest (the full walk's bulk pass, 9 Nov).
///
/// Reads its own first page rather than continuing the profile's: the shelf is in the
/// contractor's order and C4 is newest first, so the two cannot be stitched. «عرض المزيد» asks for
/// the next page only when tapped, as the site's lists do.
///
/// Shown again (a work opened from here closed), the first page is read again, as the list's own
/// pages were: the works stay drawn until it comes, then it stands in for all of them; a failure
/// keeps them and says nothing.
class ContractorWorksPage extends StatefulWidget {
  const ContractorWorksPage({
    super.key,
    required this.contractor,
    required this.total,
    required this.load,
    required this.onOpen,
    required this.onToggleSave,
  });

  /// Whose works: the attribution a saved photo carries.
  final UserModel contractor;

  /// The served count (C2's `portfolioTotal`), for the title.
  final int total;

  /// A page of C4 from a cursor, null for the first (`UsersCubit.loadPortfolioPage`).
  final Future<PortfolioPage> Function(PageCursor? cursor) load;

  final void Function(IdeaPhoto idea) onOpen;
  final Future<void> Function(IdeaPhoto idea) onToggleSave;

  @override
  State<ContractorWorksPage> createState() => _ContractorWorksPageState();
}

class _ContractorWorksPageState extends State<ContractorWorksPage> with ReadsAgainWhenShown<ContractorWorksPage> {
  final List<Map<String, dynamic>> _rows = <Map<String, dynamic>>[];
  List<ProjectModel> _projects = <ProjectModel>[];
  Map<String, IdeaPhoto> _ideas = <String, IdeaPhoto>{};
  PageCursor? _cursor;
  bool _exhausted = false;
  bool _loading = false;

  /// The first page did not come: the page says so and offers to ask again.
  bool _failed = false;

  /// Reads are numbered: an answer that comes back after a newer read began is dropped, so a first
  /// page read again cannot land under a «عرض المزيد» tapped meanwhile, nor the reverse.
  int _reads = 0;

  @override
  Future<void> readAgain() async {
    // A page of «عرض المزيد» on its way: it continues the list as drawn, so it is let finish.
    if (_loading) return;
    final int mine = ++_reads;
    try {
      final PortfolioPage page = await widget.load(null);
      if (!mounted || mine != _reads) return;
      setState(() {
        _rows
          ..clear()
          ..addAll(page.projects);
        _took(page);
        _failed = false;
      });
    } catch (_) {
      // The works drawn stay; an empty page that failed still offers to ask again.
    }
  }

  /// What a page that came leaves behind it: the tiles, the photographs, and where the list goes on.
  void _took(PortfolioPage page) {
    _projects = _rows.map(ProjectModel.fromJson).toList();
    _ideas = <String, IdeaPhoto>{
      for (final IdeaPhoto i in IdeaPhoto.fromContractor(widget.contractor, projects: _rows)) i.id: i,
    };
    _cursor = page.cursor;
    _exhausted = page.exhausted || page.cursor == null;
  }

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    if (_loading || _exhausted) return;
    final int mine = ++_reads;
    setState(() {
      _loading = true;
      _failed = false;
    });
    try {
      final PortfolioPage page = await widget.load(_cursor);
      if (!mounted || mine != _reads) return;
      setState(() {
        final Set<String> held = <String>{for (final Map<String, dynamic> r in _rows) '${r['id'] ?? ''}'};
        _rows.addAll(page.projects.where((Map<String, dynamic> r) => '${r['id'] ?? ''}'.isEmpty || !held.contains('${r['id']}')));
        _took(page);
      });
    } catch (e) {
      if (!mounted || mine != _reads) return;
      if (_rows.isEmpty) {
        setState(() => _failed = true);
      } else {
        showAlertToast(e is ApiException ? apiMessage(e) : kLoadMoreFailed, context);
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  IdeaPhoto? _ideaFor(ProjectModel project) {
    if (project.imageUrl.trim().isEmpty) return null;
    return _ideas[IdeaPhoto.idFor(project.imageUrl)];
  }

  Future<void> _toggleSave(IdeaPhoto idea) async {
    await widget.onToggleSave(idea);
    if (mounted) setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    final int total = widget.total > _rows.length ? widget.total : _rows.length;
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(context, 'الأعمال السابقة ($total)'),
      body: _body(),
    );
  }

  Widget _body() {
    if (_rows.isEmpty) {
      if (_loading) return const Center(child: CircularProgressIndicator());
      if (_failed) {
        return Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Text(kWorksUnreadable, style: TextStyle(fontSize: 14.r, color: AppTheme.textSecondary)),
              SizedBox(height: 8.h),
              TextButton(onPressed: _load, child: const Text('إعادة المحاولة')),
            ],
          ),
        );
      }
      return Center(
        child: Text('لم يضف المقاول أعمالاً بعد', style: TextStyle(fontSize: 13.r, color: AppTheme.textFaint)),
      );
    }
    return ListView(
      padding: EdgeInsets.fromLTRB(14.w, 12.h, 14.w, 24.h),
      children: <Widget>[
        LayoutBuilder(
          builder: (BuildContext context, BoxConstraints box) {
            final double gap = 10.w;
            final double width = (box.maxWidth - gap) / 2;
            return Wrap(
              spacing: gap,
              runSpacing: 10.h,
              children: <Widget>[
                for (final ProjectModel project in _projects)
                  PortfolioTile(
                    project: project,
                    idea: _ideaFor(project),
                    width: width,
                    onOpen: widget.onOpen,
                    onToggleSave: _toggleSave,
                  ),
              ],
            );
          },
        ),
        if (!_exhausted)
          Padding(
            padding: EdgeInsets.only(top: 14.h),
            child: Center(
              child: _loading
                  ? SizedBox(width: 24.r, height: 24.r, child: const CircularProgressIndicator(strokeWidth: 2))
                  : OutlinedButton(onPressed: _load, child: const Text(kLoadMore)),
            ),
          ),
      ],
    );
  }
}
