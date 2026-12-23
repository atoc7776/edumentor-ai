# EduMentor AI — Security Spec & Firestore Rules Design (Step 2)

## 1. Data Invariants
1. All family data lives strictly under `/parents/{parentUid}/...` where `parentUid == request.auth.uid`.
2. PII (`email`) exists only in `/parents/{parentUid}` and is readable/writable strictly by that owner (`isOwner(parentUid)`).
3. Write operations require a verified email (`request.auth.token.email_verified == true`).
4. Child profiles (`/students/{studentId}`) NEVER store a plaintext PIN: only `pinAlgorithm: "SHA-256"`, `pinSaltHex` (32–64 lowercase hex chars), and `pinHashHex` (exact 64 lowercase hex chars), all optional together when PIN is disabled.
5. `grade` is locked to `6`, `language` is locked to `'ro'` for students and `'ru'` for parents.
6. Every subcollection document enforces `ownerUid == parentUid == request.auth.uid` and verifies the parent document exists via `exists(...)` on create (Master Gate).
7. Every `createdAt`, `updatedAt`, and `completedAt` write timestamp must equal `request.time`.
8. Every `allow list` rule explicitly evaluates `resource.data.ownerUid == request.auth.uid` so queries cannot bypass ownership.
9. Immutable fields (`ownerUid`, `studentId`, `subjectId`, `createdAt`) cannot change on update.

## 2. The "Dirty Dozen" Rejected Payloads
1. **Cross-parent read/write**: User `B` reads `/parents/A/students/s1` -> `PERMISSION_DENIED`.
2. **Unverified email write**: User `A` (`email_verified: false`) creates `/parents/A/students/s1` -> `PERMISSION_DENIED`.
3. **Spoofed ownerUid**: User `A` creates `/parents/A/students/s1` with `ownerUid: "B"` -> `PERMISSION_DENIED`.
4. **Plaintext PIN shadow field**: User `A` adds `pin: "1234"` to student doc -> rejected by `hasOnly(...)`.
5. **Malformed hash**: User `A` sends `pinHashHex: "not-a-sha256-hash"` -> rejected by regex `^[a-f0-9]+$` and length `== 64`.
6. **Student language tampering**: User `A` sets student `language: "ru"` -> rejected (`enum: ["ro"]`).
7. **Invalid grade**: User `A` sets student `grade: 9` -> rejected (`== 6`).
8. **ID poisoning**: User `A` writes to `/parents/A/students/` + 500-char ID -> rejected by `isValidId()`.
9. **Client timestamp forgery**: User `A` writes `createdAt` in the past/future -> rejected (`== request.time`).
10. **Ghost field on update**: User `A` updates student doc with `isAdmin: true` -> rejected by `affectedKeys().hasOnly(...)`.
11. **Orphaned subcollection write**: User `A` writes `/parents/A/students/missing/sessions/s1` -> rejected by Master Gate `exists(...)`.
12. **Blanket list / oversized string**: User `A` lists another parent's collection or sends a 2000-char `displayName` -> rejected by `resource.data.ownerUid == request.auth.uid` and `size() <= 60`.

## 3. Red Team Audit Summary
- **Shadow Update Test**: Blocked by `hasAll`/`hasOnly` on `create` and `affectedKeys().hasOnly(...)` on every `update` action branch.
- **Email Spoofing Test**: No email-string admin bypass exists; writes require `request.auth.token.email_verified == true`.
- **PII Blanket Test**: `/parents/{parentUid}` allows `get` only when `isOwner(parentUid)`; `list` is explicitly denied (`if false`).
- **Query Trust Test**: Every `allow list` verifies `resource.data.ownerUid == request.auth.uid`.
- **Value Poisoning Test**: Every `update` block begins with `isValid[Entity](incoming())`, enforcing types, regexes, enums, and `.size()` limits on every field.

## 4. Step 3 Collections (`textbooks`, `textbookChunks`)
- `/textbooks/{textbookId}`:
  - Read/list/update/delete strictly restricted to `parentUid == request.auth.uid`.
  - Write requires `email_verified == true`, strict `hasAll`/`hasOnly` keys, `year` in `1990..2100`, `grade == 6`, `language == 'ro'`, `createdAt`/`updatedAt == request.time`.
  - `parentUid`, `subjectId`, `grade`, `language`, `createdAt` are immutable on update.
- `/textbookChunks/{chunkId}`:
  - Master Gate on `create`: `ownsTextbook(incoming().textbookId)` verifies via `exists()` + `get()` that the referenced textbook belongs to `request.auth.uid`.
  - Text bounded to `1..12000` chars, `page` in `1..2000`, `wordCount` in `1..2500`, `parentUid`/`textbookId`/`createdAt` immutable on update.
  - No PDF binaries or Firebase Storage paths are stored in Firestore.

> Перед широким запуском обязательно протестируйте правила в Firebase Emulator Suite / Rules Playground и при необходимости ужесточите их под ваш процесс подтверждения email.
