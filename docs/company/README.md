# The establishment

The platform belongs to **مؤسسة فوز المدنية**. Its commercial registration
certificate from the Ministry of Commerce is
[commercial-registration.pdf](commercial-registration.pdf):

| | |
|---|---|
| الاسم | مؤسسة فوز المدنية |
| الرقم الوطني الموحد | 7055348895 |
| تاريخ الإصدار | 05/10/2026 |
| نوع الكيان | مؤسسة |
| حالة السجل | نشط (as issued) |

This is the name in the copyright header at the top of every source file
(`// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.`), stamped by
`backend/tools/copyright_headers.mjs`, and the rights holder the SAIP tools put
on their covers and declarations (`backend/tools/saip_*.mjs`, `docs/saip/`).

The owner replaced the previous establishment's name with this one on
19 November 2026. `backend/etl/test/retired-name.test.mjs` refuses any push
that brings the old name back. The one place it stays is the header of each
migration that was already applied, because those files are locked by
checksum on every database that ran them.
