// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/foundation.dart' show immutable;

// THE CHATS PAGE'S TABS (owner, 13 Nov 2026, first-hand: «top two tabs closed and opened … each chat is a listing» ~17:20; the people
// tab ~18:38; and 14 Nov, first-hand: «active (for the open ones) completed (for the chats that between two parties that reached
// agreement … and closed for the chats that were about an item but this item is sold to another party», with «a small hint so to
// tell the user what each means», «more smaller and descriptive»). Three top tabs, «نشطة» «مكتملة» «مغلقة», each a chat's own mark
// (0447's `closed_as`); under «نشطة» five chips, «الكل» «العقارات» «المشاريع» «السلع» «الأشخاص», and under the other two the first
// four: a chat about no property, good or project never closes (0447's conversations_people_never_close), so a closed «الأشخاص»
// would always be empty. J1 reads one tab at a time (`state`, `kind`) and J8 counts each one.

/// A top tab, by how the conversation stands (0447's `closed_as`): still going, closed for the two who agreed, or closed for
/// everyone else. The API's words, the tab's name, and the hint above the tabs that says what the tab holds.
enum ChatTabState {
  open(
    'open',
    'نشطة',
    'محادثاتك الجارية: عن عقارات وسلع ومشاريع لم تُغلق بعد، ومع الأشخاص مباشرة. يمكنك الكتابة فيها.',
  ),
  agreed(
    'agreed',
    'مكتملة',
    'محادثات تم فيها الاتفاق بينك وبين الطرف الآخر: عقار بِيع أو أُجّر، أو سلعة بِيعت، أو مشروع انتهى. يمكنكما متابعة الكتابة فيها.',
  ),
  closed(
    'readOnly',
    'مغلقة',
    'محادثات عن عقار أو سلعة أو مشروع أُغلق، أو تم الاتفاق فيه مع شخص آخر. يمكنك قراءتها فقط، ولا يمكن إرسال رسائل جديدة فيها.',
  );

  const ChatTabState(this.wire, this.label, this.hint);

  /// J1's `state` and J8's key: the conversation's own `closedAs`, or 'open' for one not closed.
  final String wire;
  final String label;

  /// What the tab holds, in a small line above the top tabs while it is the tab shown.
  final String hint;

  /// The tab a conversation is under, by its `closedAs` ([ChatThreadModel.closedAs]): 'agreed' «مكتملة», 'readOnly' «مغلقة», and
  /// anything else, '' included, «نشطة» (the parser keeps a word it does not know out of the closings: [ChatApi]).
  static ChatTabState of(String closedAs) {
    switch (closedAs) {
      case 'agreed':
        return ChatTabState.agreed;
      case 'readOnly':
        return ChatTabState.closed;
      default:
        return ChatTabState.open;
    }
  }

  /// The chips under this top tab, in the order they are drawn: all five under «نشطة», the first four under the two closings.
  List<ChatTabKind> get kinds => this == ChatTabState.open ? _openKinds : _closedKinds;

  static const List<ChatTabKind> _openKinds = <ChatTabKind>[
    ChatTabKind.all,
    ChatTabKind.property,
    ChatTabKind.request,
    ChatTabKind.listing,
    ChatTabKind.people,
  ];
  static const List<ChatTabKind> _closedKinds = <ChatTabKind>[
    ChatTabKind.all,
    ChatTabKind.property,
    ChatTabKind.request,
    ChatTabKind.listing,
  ];
}

/// A chip: every conversation of the top tab, or those about one kind of listing, or the people chats.
enum ChatTabKind {
  all('all', 'الكل'),
  property('property', 'العقارات'),
  request('request', 'المشاريع'),
  listing('listing', 'السلع'),
  people('people', 'الأشخاص');

  const ChatTabKind(this.wire, this.label);

  /// J8's key under each state; J1's `kind`, except [all], which J1 is asked without one.
  final String wire;
  final String label;

  /// The chip a conversation about [advertKind] is listed under, by the API's word for its advert: a property's, a good's
  /// and a project's under their own chips, and ANYTHING ELSE under «الأشخاص», the pair's general chat (''), a sponsored ad's
  /// ('sponsoredAd') and a kind this build does not know. The server's complement rule (PLAN §19.2: `coalesce(advert_kind, '')
  /// NOT IN ('property', 'listing', 'request')`), so the two sides put each conversation under the same chip. Every place the
  /// app puts a row in a tab asks this one function.
  static ChatTabKind of(String advertKind) {
    switch (advertKind) {
      case 'property':
        return ChatTabKind.property;
      case 'listing':
        return ChatTabKind.listing;
      case 'request':
        return ChatTabKind.request;
      default:
        return ChatTabKind.people;
    }
  }
}

/// One tab of the page: a top tab and one of its chips. J1 reads it (`state`, and `kind` unless [ChatTabKind.all]), the cubit
/// keeps its list, cursor and freshness, and J8 counts its unread messages.
@immutable
class ChatTab {
  const ChatTab(this.state, this.kind);

  final ChatTabState state;
  final ChatTabKind kind;

  /// Where the page opens: the conversations still going, all of them.
  static const ChatTab openAll = ChatTab(ChatTabState.open, ChatTabKind.all);

  /// The tabs a conversation in [state] whose chip is [kind] is listed under: its top tab's «الكل», and its own chip.
  static List<ChatTab> holding(ChatTabState state, ChatTabKind kind) =>
      <ChatTab>[ChatTab(state, ChatTabKind.all), ChatTab(state, kind)];

  /// J1's query for this tab: its state, and its kind unless it is «الكل».
  Map<String, String> get query => <String, String>{
        'state': state.wire,
        if (kind != ChatTabKind.all) 'kind': kind.wire,
      };

  @override
  bool operator ==(Object other) => other is ChatTab && other.state == state && other.kind == kind;

  @override
  int get hashCode => Object.hash(state, kind);

  @override
  String toString() => 'ChatTab(${state.wire}, ${kind.wire})';
}
