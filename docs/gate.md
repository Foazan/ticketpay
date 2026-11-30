# QR codes and gate validation

How a buyer's ticket gets them through the gate, and why a screenshot, a forged code or two gates scanning at once cannot let anyone in twice.

## The buyer's QR

The ticket page (`/buyer/tickets/<id>`) shows an entry QR while the ticket is active.

- **Opaque.** The QR holds `TP1.` followed by 32 random characters (24 random bytes). It contains no ticket id, name, email or event. A guessed or incremented value finds nothing.
- **Hashed at rest.** The API stores only the SHA-256 of the token in `ticket_qr_tokens`, with the ticket, the owner it was issued to and an expiry time. A database leak gives no usable QR.
- **Short-lived.** Each code is accepted for 90 seconds. The page fetches a new one every 30 seconds and whenever it comes back into view, so a screenshot or forwarded photo stops working almost at once.
- **Single use.** The token is marked used in the same transaction that admits the holder.
- **Owner only.** `GET /v1/tickets/:id/qr` answers only the ticket's owner. For anyone else the ticket does not exist (404).

Under the QR is a **manual code** (`TP-XXXX-XXXX`, Crockford base32 without I, L, O and U so it can be read aloud). It is the fallback when the gate camera cannot read the screen. It is shown only to the owner and only while the ticket is active. Gate endpoints are rate limited, so guessing codes is not practical.

## The gate screens

Gate staff log in with a `GATE_STAFF` account.

1. **`/gate`**: the events an administrator assigned to them, with how many tickets have been admitted.
2. **`/gate/<eventId>`**: the scanner.
   - The camera reads the QR automatically (jsQR in the browser). Browsers allow the camera only on HTTPS or `localhost`.
   - If there is no camera, staff type the manual code. Case, spaces and dashes do not matter.
   - A scan only **validates**. If the ticket is valid, staff see the holder's name, tier and ticket number, and press **Admit** to redeem it. **Don't admit** leaves the ticket untouched.
   - **ID check.** When the organizer turns on "Check ID at the gate" for an event, the check is mandatory. The gate list and scanner show "Photo ID check required", and staff cannot switch it off. After a valid scan, Admit stays disabled until they confirm they compared a photo ID (KTP, SIM or passport) with the holder's name, which is the full name of the buyer's account. The API enforces it too: a redeem without `idChecked: true` answers `ID_CHECK_REQUIRED` and uses up nothing, so the same QR still admits once the ID is confirmed. The audit row for the admission records `idCheckRequired` and `idChecked`. At events without the requirement, staff can still choose to check an ID. Buyers can correct their name on the Account page (`/account`); if they rename their account after buying a ticket, the scan result says so with the date, so staff check the ID with extra care, and the change is in the audit log with the old and new name. Nothing is photographed or stored, and no ID number is ever entered.
   - **Reading the name from the card (optional).** Under the ticket result, "Scan ID card" (or "Read name from ID card" when the holder has no NIK) opens a full-screen camera with a card-shaped guide; the capture is cropped to the guide at the camera's full resolution. "Choose a photo instead" is the fallback when the camera cannot open, and the QR camera pauses meanwhile because most phones allow one camera stream at a time. When the holder registered a NIK, the reader looks for the NIK only and the server compares it (see the NIK check below); names are not compared then, because OCR misreads them too often on a real KTP (one test read "JUND MUHAMMAD ALLZ AS" for "Jundi Muhammad Fauzan") while the NIK is exact, and the confirmation staff tick becomes "the photo on the ID card is the person in front of me". For a holder without a NIK, the phone reads the card with OCR (tesseract.js, running in the browser), finds the "Nama" line and compares it word by word with the holder's name, allowing for a misread letter or a word split in two. It shows Name matches, Name partly matches, Name does not match, or Could not read the name, together with the name it read. It never shows the NIK or anything else on the card. The photo and the text are discarded at once, and nothing from the card is sent to the server: the OCR engine and its English language data (about 4 MB, loaded on first use) are served by TicketPay itself from `/ocr`, copied there from `node_modules` by `apps/web/scripts/copy-ocr-assets.mjs` before `dev` and `build`. The reader only advises: staff still compare the photo with the person and tick the confirmation themselves. The admission's audit row records how the ID was checked (`idCheckMethod`: `VISUAL`, `OCR_MATCH`, `OCR_PARTIAL` or `OCR_NO_MATCH`). Reading takes several passes and stops at the first that yields a well-formed NIK: the whole card in grey with automatic de-skew; the NIK line cut out, enlarged and read as digits only; the whole card with a local threshold (for glare and uneven light); and, for an uploaded photo, the card turned a quarter turn either way. Because one misread digit can still give a well-formed NIK (3 read as 9 is another province), the NIK line is read in more than one way and the reads vote (`vote()` in `apps/web/lib/id-ocr.ts`). Measured on a fictional KTP photographed nine ways (small in the frame, tilted, sideways, dim, glare), every NIK was read correctly except where a glare spot covered the digits; that case says it could not read the card. Real cards are harder than test images: fill the guide with the card, and tilt it so no reflection sits on the NIK.
   - **NIK check.** At an event that checks ID, buyers must have a NIK registered on their account (see below), and the gate compares it with the NIK on the KTP they show. After a valid scan the result says "The holder registered a NIK ending in 0001". Scanning the card fills it in automatically; staff can also type the 16 digits. The phone sends that NIK to the server, which compares it with the holder's fingerprint and answers match or no match. Admit stays disabled until it matches, the API refuses to admit without a matching NIK (`ID_CHECK_REQUIRED`) or with another one (`NIK_MISMATCH`, audited as `gate.nik_mismatch`), and nothing is consumed on a refusal. The NIK is never shown on the gate screen, stored or logged; the audit row records only `nikCheck` and whether it was scanned or typed (`nikEntry`). Holders of tickets bought before they registered a NIK show "No NIK on this account" and are checked by name and photo only.

## NIK registration

Buyers register their NIK on the Account page, or at checkout when an event checks ID and they have none yet (the order API refuses with 403 otherwise). They can type it or scan their KTP; the scan runs on their device. With their consent TicketPay checks the format (16 digits, a province code, regency and district, a birth date with 40 added for women, a non-zero sequence) and stores only:

- `users.nik_hmac`: HMAC-SHA256 of the NIK with `NIK_HMAC_SECRET`, a keyed fingerprint. A plain hash would not be enough, because NIKs are structured enough to try them all. The column is unique, so **one NIK can hold one account**: a second account with the same NIK is refused (audited as `user.nik_rejected_duplicate`), which stops one person buying through many accounts.
- `users.nik_last4`: the last four digits, shown back as `•••• •••• •••• 0001`.

Buyers can remove their NIK unless they hold unused tickets for an event that checks ID. What this does not do: prove that the NIK belongs to the person registering it. That needs Dukcapil or a certified digital identity provider. The gate is where it counts, since the visitor must show a physical KTP with that NIK and a photo that matches their face. The seeded buyers have fictional NIKs (`DEMO_NIKS` in `packages/database`).
   - On a phone the result appears above the camera, so staff never scroll to read it.

Results:

| Outcome | Shown as | Meaning |
|---|---|---|
| `VALID` | green, with Admit | All checks pass. Nothing is changed yet. |
| `ADMITTED` | green | Redeemed. |
| `ALREADY_REDEEMED` | amber | Used before. Shows when and by which gate staff member. |
| `EXPIRED` | amber | The QR is older than 90 seconds. The holder should refresh the page. |
| `INVALID` | red | Unknown, forged or malformed QR or code. |
| `WRONG_EVENT` | red | The ticket is for another event. Its holder is not shown. |
| `NOT_PAID` | red | The payment or order is not settled. |
| `CANCELLED` | red | Cancelled, refunded or expired ticket. |
| `OWNERSHIP_MISMATCH` | red | The QR was issued to a previous holder, or the NFT is not at the holder's address. |

Gate staff see only what they need to admit someone: name, tier, ticket number and NFT id. No email, phone or payment data.

## Validation checks (section 9.3)

`POST /v1/gate/validate` and `POST /v1/gate/redeem` take `{ eventId, qr }` or `{ eventId, code }` and run, in order:

1. **Authorized staff.** The account must be assigned to `eventId` in `gate_event_permissions`, otherwise 403.
2. **Token validity.** The QR hash or manual code must match a ticket, otherwise `INVALID`.
3. **Event match.** `WRONG_EVENT` otherwise.
4. **Cancellation.** A cancelled or expired ticket, or a refunded order, gives `CANCELLED`.
5. **Payment status.** The payment and the order must both be `PAID`, otherwise `NOT_PAID`.
6. **Previous redemption.** `ALREADY_REDEEMED`, with time and staff name.
7. **Ownership.** The QR must have been issued to the ticket's current owner. The QR must also be unused and unexpired.
8. **On-chain ownership** (validate only, when the chain is on and the ticket is minted). The NFT owner must be the holder's custodial address. This check is limited to 3 seconds so a slow RPC never holds up a queue. If the chain cannot be reached it reports `SKIPPED` and does not block entry.

The ticket category (tier) is returned so staff can check wristbands or zones.

## Single-use redemption (section 9.4)

`redeem` runs every check again inside one database transaction:

1. `SELECT … FOR UPDATE` locks the ticket row. A second gate scanning the same ticket at the same moment waits here.
2. The QR token is marked used, but only if it was still unused.
3. The ticket goes from `ACTIVE` to `REDEEMED`, but only if it was still `ACTIVE`.
4. A row is inserted into `ticket_redemptions`. Its unique `ticket_id` is the final guard.

Whoever gets the lock second sees `REDEEMED` and gets `ALREADY_REDEEMED`. Tests fire ten simultaneous redeems of one QR from two gate accounts, and three QR codes plus the manual code for one ticket at once. Exactly one is admitted each time (T19).

Every admission is written to `audit_logs` (`ticket.redeemed`, with gate staff, event, method and IP address).

## On-chain redemption

The database decides admission, so the gate works at full speed even when Sepolia is slow. After the transaction commits, the API queues a `redeem` job on the same chain queue as minting (concurrency 1, job id `redeem-<ticketId>`). The job:

- waits for the mint first, if the ticket was admitted before its NFT existed;
- checks for an earlier redeem transaction and uses its receipt if it was mined;
- reads `ticketStatus` on the contract:
  - already Redeemed: recorded rather than sent again;
  - Cancelled: marked for manual reconciliation;
- calls `redeem(tokenId)` with the signer's `GATE_ROLE`, waits for confirmation and stores the transaction hash;
- sets `ticket_redemptions.chain_status` to `CONFIRMED`.

**Nothing claims an on-chain redeem that did not happen.** Until it is confirmed, the buyer's ticket page shows "On-chain redeem pending" (or "delayed, retrying"), and no transaction hash is shown. Failed jobs are retried with backoff, and a sweep re-queues pending redemptions every minute and failed ones every 10 minutes. A ticket cancelled on-chain is left for an administrator to reconcile; failed redeems can be retried from the admin Blockchain page.

## Test coverage

| Test | Where |
|---|---|
| T15 valid QR accepted, then admitted once | `apps/api/test/gate.e2e-spec.ts`, and in a browser with a fake camera showing the real QR in `apps/web/e2e/gate.spec.ts` |
| T16 invalid, forged, malformed and expired QR rejected | gate suite |
| T17 already redeemed: same QR, an older QR, or the manual code | gate suite, browser suite |
| T18 another buyer cannot get the QR; a QR issued to a previous holder fails | gate suite |
| T19 simultaneous redemptions: exactly one succeeds | gate suite |
| T22 gate staff cannot create, pay for or read payments and orders | gate suite |
| On-chain redeem, redeem before mint, crash recovery, chain outage | `apps/api/test/chain.e2e-spec.ts` |

## Trying it

1. Log in as `buyer@ticketpay.example`, buy a Soundwave Festival ticket and open it from My Tickets.
2. In another browser (or a private window), log in as `gate@ticketpay.example` (password `TicketPay123!`). Open **Gate**, then **Soundwave Festival 2026**.
3. Point the camera at the buyer's screen, or type the manual code shown under the QR.

On a phone over your local network the camera needs HTTPS. Over plain `http://<laptop-ip>:3000` use the manual code, or open the scanner on the laptop itself (`localhost`).
