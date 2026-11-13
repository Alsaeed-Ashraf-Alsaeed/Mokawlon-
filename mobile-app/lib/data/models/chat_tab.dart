// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/foundation.dart' show immutable;

// THE CHATS PAGE'S TABS (owner, 13 Nov 2026, first-hand: «top two tabs closed and opened … each chat is a listing» ~17:20; the people
// tab ~18:38). Two top tabs, «مفتوحة» and «مغلقة»; under «مفتوحة» five chips, «الكل» «العقارات» «المشاريع» «السلع» «الأشخاص», and under
// «مغلقة» the first four: a chat about no property, good or project never closes (0447's conversations_people_never_close), so a
// closed «الأشخاص» would always be empty. J1 reads one tab at a time (`state`, `kind`) and J8 counts each one.

/// A top tab: the conversations still open, or those whose listing closed (0447's `closed_at`). The API's words.
enum ChatTabState {
  open('open', 'مفتوحة'),
  closed('closed', 'مغلقة');

  const ChatTabState(this.wire, this.label);

  /// J1's `state` and J8's key.
  final String wire;
  final String label;

  /// The chips under this top tab, in the order they are drawn: all five under «مفتوحة», the first four under «مغلقة».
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

  /// Where the page opens: the open conversations, all of them.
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
