// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The sponsored advert's page draws «مراسلة» (owner, 10 Nov 2026: contact is through the app only), so
// every harness that opens it needs a ChatCubit above it, as the app's shell provides one. This store
// can open any conversation and does nothing else: those tests are about the advert, not the chat.
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';

class _OpenAnyChat implements ChatStore {
  @override
  bool canOpen(ChatParty other) => true;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// A ChatCubit over a store that can open any conversation.
ChatCubit openChatCubit() => ChatCubit(store: _OpenAnyChat());
