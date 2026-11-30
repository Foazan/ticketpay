\# TicketPay — Running Guide



\## Requirements



Before running TicketPay, make sure the following are installed:



\- Node.js 20 or newer

\- pnpm 10

\- Docker Desktop



\## 1. Clone Repository



```bash

git clone https://github.com/Foazan/ticketpay.git

cd ticketpay

```



\## 2. Install Dependencies



```bash

pnpm install

```



\## 3. Setup Environment



Create the `.env` file from `.env.example`.



\### Windows PowerShell



```powershell

Copy-Item .env.example .env

```



\### Linux / macOS



```bash

cp .env.example .env

```



Then generate the required secrets:



```bash

pnpm secrets

```



Copy the generated values into `.env`.



\## 4. Start Infrastructure



Make sure Docker Desktop is running.



```bash

pnpm infra:up

```



\## 5. Setup Database



Run the database migration:



```bash

pnpm db:migrate

```



Then load the demo data:



```bash

pnpm db:seed

```



\## 6. Run TicketPay



Start the development server:



```bash

pnpm dev

```



After the server starts, open:



\*\*http://localhost:3000\*\*



The API runs on:



\*\*http://localhost:4000\*\*



\## 7. Demo Accounts



Password for the demo accounts:



```text

TicketPay123!

```



| Role | Email |

|---|---|

| Buyer | buyer@ticketpay.example |

| Organizer | organizer@ticketpay.example |

| Gate Staff | gate@ticketpay.example |

| Administrator | admin@ticketpay.example |



\## 8. Try a Purchase



With the default mock payment configuration:



1\. Open an event.

2\. Choose a ticket.

3\. Click \*\*Buy tickets\*\*.

4\. Complete the demo payment.

5\. Choose the payment result:

&#x20;  - Success

&#x20;  - Failure

&#x20;  - Expiry

6\. The system will process the selected result and issue the ticket when payment succeeds.



\## 9. Stop TicketPay



To stop the development server:



```text

Ctrl + C

```



To stop PostgreSQL and Redis:



```bash

pnpm infra:down

```



\## Notes



\- Do not upload `.env` to GitHub.

\- Use `.env.example` as the configuration template.

\- TicketPay uses fictional demo data for local development.

\- Payment uses Midtrans Sandbox or mock payment.

\- TicketPay is an academic prototype and does not process real funds.



\## Quick Start



For a quick setup after installing the required software:



```bash

git clone https://github.com/Foazan/ticketpay.git

cd ticketpay

pnpm install

```



Then create `.env`, generate the required secrets, and run:



```bash

pnpm secrets

pnpm infra:up

pnpm db:migrate

pnpm db:seed

pnpm dev

```



Open:



\*\*http://localhost:3000\*\*

