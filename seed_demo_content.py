"""Seed a worked transaction onto the two demo accounts.

Written with the field names taken from the models rather than guessed:
`AskedService.toJson`, `ServiceApplication.toJson`, `ChatThreadModel` and
`ChatFirestore.sendMessage`. Document ids follow what the app writes —
`DateTime.now().toString()` for a request, the contractor's phone for an
application, and `sorted(digits(a), digits(b)).join('_')` for the thread.

Everything is labelled تجريبي: this lands in the public feed, where real
contractors browse, and somebody quoting a job that does not exist is a real
cost to a real person.
"""
import json, subprocess, sys, urllib.request, urllib.parse, urllib.error

PROJECT = 'mokawlon-2c4da'
BASE = f'https://firestore.googleapis.com/v1/projects/{PROJECT}/databases/(default)/documents'
TOKEN = subprocess.run(['gcloud', 'auth', 'print-access-token'],
                       capture_output=True, text=True).stdout.strip()
assert TOKEN, 'no access token'

CUSTOMER, CONTRACTOR = '+201555767012', '+201555767011'
CUSTOMER_NAME, CONTRACTOR_NAME = 'عميل التجربة', 'السعيد أشرف'
IMG1 = ('https://firebasestorage.googleapis.com/v0/b/mokawlon-2c4da.appspot.com/o/'
        'images%2FIMG-20231005-WA0004.jpg?alt=media&token=75466f99-53c1-437d-9048-1d76f4e7ce28')
IMG2 = ('https://firebasestorage.googleapis.com/v0/b/mokawlon-2c4da.appspot.com/o/'
        'images%2FIMG-20230922-WA0133.jpg?alt=media&token=1c1eaa8f-388b-4df6-9b63-1d8dabfe08e0')

REQ_ID = '2026-09-04 09:15:22.418000'
APP_ID = CONTRACTOR
SENT_1 = '2026-09-04T10:15:00Z'
SENT_2 = '2026-09-04T10:21:00Z'
THREAD = '201555767011_201555767012'


def val(v):
    if isinstance(v, bool):  return {'booleanValue': v}
    if isinstance(v, int):   return {'integerValue': str(v)}
    if isinstance(v, float): return {'doubleValue': v}
    if isinstance(v, str):   return {'stringValue': v}
    if isinstance(v, list):  return {'arrayValue': {'values': [val(x) for x in v]}}
    if isinstance(v, dict):  return {'mapValue': {'fields': {k: val(x) for k, x in v.items()}}}
    raise TypeError(type(v))



def _checked(fields, label):
    """Refuse a document whose values were not wrapped by `val`.

    Three of them were not, and Firestore reported it as
    `Invalid value at 'document.fields[2].value'` — an index, not a name,
    against a document with eight fields. Cheap to prevent, tedious to read.
    """
    for k, v in fields.items():
        if not isinstance(v, dict) or not v:
            raise TypeError(f'{label}: field {k!r} is not a wrapped value')
    return fields

def ts(iso):
    return {'timestampValue': iso}


def write(path, fields, label):
    body = json.dumps({'fields': _checked(fields, label)}).encode()
    req = urllib.request.Request(f'{BASE}/{path}', data=body, method='PATCH',
        headers={'Authorization': f'Bearer {TOKEN}', 'Content-Type': 'application/json'})
    try:
        urllib.request.urlopen(req).read()
        print(f'  ok    {label}')
    except urllib.error.HTTPError as e:
        print(f'  FAIL  {label}: {e.code} {e.read()[:200]}')
        sys.exit(1)


q = lambda s: urllib.parse.quote(s, safe='')
C, K, R = q(CUSTOMER), q(CONTRACTOR), q(REQ_ID)

print('1/4  the customer publishes a project request')
write(f'users/{C}/askedServices/{R}', {k: val(v) for k, v in {
    'customerName': CUSTOMER_NAME,
    'customerImageUrl': '',
    'customerPhone': CUSTOMER,
    'serviceDetails': '(مشروع تجريبي للعرض) أرغب في تشطيب فيلا دورين بمساحة 300 متر '
                      'في حي الياسمين بالرياض. المطلوب أعمال السباكة والكهرباء والدهانات، '
                      'مع تركيب السيراميك في الأرضيات. العظم منتهي والموقع جاهز للعمل.',
    'date': REQ_ID,
    'location': 'الرياض',
    'isOpen': True,
    'status': 'open',
    'completedAt': '',
    'applicationsCount': 1,
    'views': 34,
    'services': ['سباك', 'كهربائي', 'دهان'],
    'budgetMin': 80000,
    'budgetMax': 120000,
    'images': [IMG1, IMG2],
    'inspirationImages': [],
    'isUrgent': False,
    'locationUrl': '',
}.items()}, 'askedServices/<request>')

print('2/4  the contractor sends a priced quote')
write(f'users/{C}/askedServices/{R}/applications/{q(APP_ID)}', {k: val(v) for k, v in {
    'contractorPhone': CONTRACTOR,
    'contractorName': CONTRACTOR_NAME,
    'contractorImageUrl': '',
    'message': 'اطلعت على الصور والمواصفات. العرض يشمل السباكة والكهرباء والدهانات '
               'وتركيب السيراميك، بمواد من الفئة الأولى وضمان سنتين على التنفيذ، '
               'ويبدأ العمل خلال أسبوع من الموافقة.',
    'date': '2026-09-04 10:02:11.240000',
    'status': 'pending',
    'price': 96000,
    'durationDays': 45,
    'materials': 'included',
    'validDays': 14,
    'projectSummary': 'تشطيب فيلا دورين — الرياض',
    'projectLocation': 'الرياض',
    'customerName': CUSTOMER_NAME,
    'visitAt': '',
    'visitStatus': 'none',
    'visitProposedBy': '',
}.items()}, 'applications/<quote>')

print('3/4  the conversation between them')
write(f'chats/{THREAD}', {
    'participants': val([CUSTOMER, CONTRACTOR]),
    'participantNames': val({CUSTOMER: CUSTOMER_NAME, CONTRACTOR: CONTRACTOR_NAME}),
    'lastMessageText': val('تمام، في انتظار زيارتك للموقع.'),
    'lastMessageAt': ts(SENT_2),
    'lastMessageSender': val(CUSTOMER),
    'unread': val({CUSTOMER: 0, CONTRACTOR: 1}),
    'projectSummary': val('تشطيب فيلا دورين — الرياض'),
}, 'chats/<thread>')

print('4/4  two messages in it')
for i, (sender, text, at) in enumerate([
    (CONTRACTOR, 'السلام عليكم، أرسلت لك عرض السعر. هل يمكنني زيارة الموقع يوم السبت؟', SENT_1),
    (CUSTOMER, 'تمام، في انتظار زيارتك للموقع.', SENT_2),
], start=1):
    mid = f'seed{i:02d}'
    write(f'chats/{THREAD}/messages/{mid}', {
        'id': val(mid),
        'senderPhone': val(sender),
        'text': val(text),
        'sentAt': ts(at),
    }, f'messages/{mid}')

print('\ndone')
