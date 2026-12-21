**GLOBAL SPORTSBOOK PLATFORM**

*System Architecture & Design Blueprint*

Prepared by FOUR (four.africa)

Version 1.0 • June 2026

**CONFIDENTIAL**

**1. Executive Summary**

This document defines the complete system architecture for a fully
licensed, globally deployable sportsbook platform. It covers domain
design, technology stack, API integration strategy, security posture,
compliance requirements, scalability model, and operational concerns ---
from a greenfield system to production.

The architecture is designed to serve a Kenyan primary market
(BCLB-licensed) while being structurally capable of multi-jurisdiction
expansion across Africa and globally.

  ---------------------- ------------------------------------------------
  **Primary Market**     Kenya (BCLB) with Africa-wide expansion

  **Core Offering**      Sports betting, virtual sports, casino games

  **Architecture Style** Modular monolith → microservices (phase-based)

  **Primary Languages**  TypeScript (services), Go (high-throughput), SQL

  **Deployment Target**  Multi-region cloud (AWS / GCP) + edge CDN

  **Compliance**         BCLB, GDPR, AML/KYC, ISO 27001 aligned

  **Primary Payments**   M-Pesa STK Push, Airtel Money, Visa/Mastercard
  ---------------------- ------------------------------------------------

**2. Domain Model (DDD Bounded Contexts)**

The platform is decomposed into eight bounded contexts. Each owns its
data, exposes its interface via well-defined contracts, and can be
deployed independently. This prevents the \"big ball of mud\" that kills
most sportsbook platforms at scale.

**2.1 Bounded Contexts**

  ---------------- -------------------------- ---------------------------
  **Context**      **Responsibility**         **Key Aggregates**

  Identity & Auth  Registration, login,       User, Session, KYCRecord
                   sessions, 2FA, KYC
                   triggers

  Player Account   Wallet, balance,           Account, Transaction, Bonus
  (PAM)            transaction ledger,
                   bonuses

  Catalog          Sports, leagues, events,   Sport, Event, Market,
                   markets, selections        Selection

  Odds Engine      Real-time odds ingestion,  OddsSnapshot, MarketOdds
                   margin application,
                   suspension

  Bet Slip &       Bet placement, validation, BetSlip, Bet, Leg
  Wagering         acceptance, bet history

  Settlement       Result ingestion, bet      Result, Settlement, Payout
                   grading, payout
                   calculation

  Risk & Trading   Liability tracking, bettor Exposure, BettorProfile,
                   profiling, stake limiting  Limit

  Compliance       AML monitoring,            AMLAlert, SelfExclusion,
                   responsible gaming,        Report
                   regulatory reporting
  ---------------- -------------------------- ---------------------------

**2.2 Context Map**

> Identity ──────► PAM (Account creation triggers wallet)
>
> PAM ────────────► Wagering (Balance checks & deductions)
>
> Catalog ────────► Odds Engine (Events feed)
>
> Odds Engine ────► Bet Slip (Live odds at time of placement)
>
> Bet Slip ───────► Risk (Exposure updates on every bet)
>
> Settlement ─────► PAM (Payout credits)
>
> Compliance ◄────── PAM + Wagering + Identity (Event streams)

**3. System Architecture Overview**

**3.1 Logical Layers**

  ------------------- ---------------------------------------------------
  **Layer**           **Components**

  Edge / CDN          Cloudflare (DDoS, WAF, geo-routing, cache)

  API Gateway         Kong or AWS API Gateway (rate limit, auth, routing)

  Presentation        Next.js 15 SSR web app + React Native / Expo mobile
                      app

  Services            TypeScript microservices (Node/Fastify) + Go for
                      hot paths

  Async Backbone      Apache Kafka (event streaming between all contexts)

  Data Stores         PostgreSQL (primary), Redis (cache/sessions),
                      Elasticsearch (search/logs)

  External Feeds      Sportradar UOF, LSports, Kiron, Evolution,
                      Pragmatic, M-Pesa Daraja

  Infra /             Kubernetes (EKS/GKE), Terraform IaC, ArgoCD GitOps
  Orchestration
  ------------------- ---------------------------------------------------

**3.2 C4 System Context**

> ┌─────────────────────────────────────────────────────────────────┐
>
> │ INTERNET / PLAYERS │
>
> │ Web Browser Mobile App (iOS/Android) USSD (fallback) │
>
> └───────────────────────────┬─────────────────────────────────────┘
>
> │ HTTPS / WSS
>
> ┌───────────────────────────▼─────────────────────────────────────┐
>
> │ CLOUDFLARE EDGE (WAF + CDN + DDoS) │
>
> └───────────────────────────┬─────────────────────────────────────┘
>
> │
>
> ┌───────────────────────────▼─────────────────────────────────────┐
>
> │ API GATEWAY (Kong) │
>
> │ Auth │ Rate Limit │ Routing │ Logging │
>
> └──┬────────┬───┴──────────────┬────────────┬────────────────────┘
>
> │ │ │ │
>
> \[Auth\] \[PAM\] \[Catalog\] \[Wagering\] \... services
>
> │ │ │ │
>
> └──────────────── KAFKA EVENT BUS ──────────────────────────────┘
>
> │ │ │ │
>
> \[Risk\] \[Settlement\] \[Compliance\] \[Odds Engine\]
>
> *⚡ All inter-service communication for non-latency-critical paths
> goes through Kafka. Synchronous REST/gRPC only where \< 50ms response
> is required (e.g. bet acceptance).*

**4. Technology Stack**

**4.1 Backend Services**

  ---------------- -------------- ---------------- ---------------------------
  **Service /      **Language**   **Framework**    **Rationale**
  Context**

  API Gateway      N/A            Kong OSS         Plugin ecosystem, rate
                                                   limiting, JWT validation

  Identity & Auth  TypeScript     Fastify + Lucia  Type safety, fast cold
                                  Auth             starts

  PAM / Wallet     TypeScript     Fastify + Prisma Strong typing for financial
                                                   logic

  Odds Ingestion   Go             net/http +       Sub-millisecond fan-out to
                                  goroutines       thousands of markets

  Odds API (read)  Go             Gin + Redis      High read throughput, low
                                  cache            latency

  Bet Acceptance   Go             Gin              Latency-critical ---
                                                   rejects bad bets fast

  Settlement       TypeScript     Fastify + Bull   Reliable job processing,
                                  queue            retry semantics

  Risk Engine      TypeScript     Fastify + Prisma Complex business logic,
                                                   readable

  Compliance       TypeScript     Fastify + Kafka  Event-driven AML stream
                                                   processing

  Notifications    Go             FCM + Bulk      High-volume push + SMS for
                                  Talking          Africa
  ---------------- -------------- ---------------- ---------------------------

**4.2 Frontend**

  ---------------------- ------------------------------------------------
  **Web App**            Next.js 15 (App Router, SSR for SEO) +
                         TailwindCSS + shadcn/ui

  **Mobile App**         Expo / React Native (iOS + Android) --- same
                         codebase

  **State Management**   Zustand (client) + React Query / TanStack
                         (server state)

  **Real-time**          WebSocket (live odds) + SSE (scores/results)

  **Type Safety**        TypeScript strict mode + Zod for runtime schema
                         validation

  **Monorepo**           pnpm workspaces --- shared types between
                         frontend and backend
  ---------------------- ------------------------------------------------

**4.3 Data Layer**

  ---------------------- ------------------------------------------------
  **Primary DB**         PostgreSQL 16 --- all transactional data (bets,
                         wallets, users)

  **Cache / Sessions**   Redis Cluster --- odds cache (TTL 1s), sessions,
                         rate limit counters

  **Search**             Elasticsearch --- event/market search, audit log
                         querying

  **Time-series**        TimescaleDB (PostgreSQL ext) --- odds movement
                         history, analytics

  **Object Storage**     AWS S3 / Cloudflare R2 --- KYC documents,
                         reports, exports

  **Queue / Jobs**       BullMQ (Redis-backed) --- settlement jobs,
                         notification queues

  **Event Streaming**    Apache Kafka --- inter-service events, audit
                         trail, compliance feed
  ---------------------- ------------------------------------------------

**4.4 Infrastructure**

  ---------------------- ------------------------------------------------
  **Cloud Provider**     AWS primary (eu-west-1 + af-south-1) + GCP
                         failover

  **Containers**         Docker + Kubernetes (EKS) --- all services
                         containerized

  **IaC**                Terraform --- all cloud resources
                         version-controlled

  **GitOps / Deploy**    ArgoCD --- declarative, auditable deployments

  **CI/CD**              GitHub Actions --- lint, test, build, push,
                         deploy

  **Service Mesh**       Istio --- mTLS between services, traffic
                         management

  **CDN / Edge**         Cloudflare --- static assets, API caching, DDoS
                         protection

  **Secrets**            AWS Secrets Manager + HashiCorp Vault
  ---------------------- ------------------------------------------------

**5. External API Integration Architecture**

**5.1 Feed Ingestion Pipeline**

External odds and data feeds must never talk directly to application
services. All feeds flow through a dedicated Ingestion Layer that
normalises, validates, and publishes to Kafka. This decouples your
platform from provider-specific protocols.

> SPORTRADAR UOF (AMQP) ──► Feed Adapter (Go) ──► Kafka: odds.prematch
>
> LSPORTS TRADE (TCP) ──► Feed Adapter (Go) ──► Kafka: odds.live
>
> BETSAPI REST ──► Feed Adapter (TS) ──► Kafka: odds.live
>
> KIRON VIRTUAL (WebSocket)► Feed Adapter (Go) ──► Kafka: virtual.events
>
> RESULTS FEED ──► Feed Adapter (TS) ──► Kafka: results.official
>
> *⚡ Go is chosen for all high-frequency feed adapters. A single
> goroutine can consume a Sportradar AMQP stream and fan out 50,000+
> market updates per second with \< 2ms overhead.*

**5.2 Odds Engine Design**

-   Consume from Kafka topics: odds.prematch, odds.live

-   Apply operator margin (configurable per sport/league/market)

-   Check suspension rules (event started, result known, integrity flag)

-   Write to Redis with 1-second TTL --- this is the hot read path

-   Publish to Kafka: odds.processed --- consumed by Risk Engine and
    BetSlip

-   Persist full odds history to TimescaleDB for analytics and audit

**5.3 API Provider Matrix**

  ------------------ ---------------- -------------- ---------------------
  **Data Type**      **Primary        **Fallback**   **Protocol**
                     Provider**

  Pre-match          Sportradar UOF   API-Sports     AMQP / REST
  fixtures + odds

  Live / in-play     LSports TRADE    BetsAPI        TCP / WebSocket
  odds

  Results &          Sportradar       BetsAPI        REST polling
  settlement                          Results

  Virtual sports     Kiron            Golden Race    WebSocket
                     Interactive

  Casino games       Pragmatic Play   Evolution      REST + WebSocket

  Crash games        Spribe           Smartsoft      REST + WebSocket
  (Aviator)

  Live casino tables Evolution Gaming Pragmatic Live REST + WebSocket

  Player identity    Smile Identity   Jumio          REST
  (KYC)

  Payments (M-Pesa)  Safaricom Daraja Pesapal        REST + STK Push

  Payments (cards)   Flutterwave      Cellulant      REST
  ------------------ ---------------- -------------- ---------------------

> *⚠ Never expose raw provider API keys to frontend clients. All
> provider calls must be proxied through your backend. Keys stored in
> AWS Secrets Manager, rotated every 90 days.*

**6. Real-time Architecture**

**6.1 Live Odds Delivery**

Live betting is the most technically demanding part of a sportsbook.
Odds can change every 300ms during a match. The delivery chain must be:

> LSports/Sportradar Feed
>
> │ (AMQP/TCP)
>
> ▼
>
> Go Feed Adapter ──► Kafka (odds.live) ──► Odds Engine (Go)
>
> │
>
> Redis PUBLISH (pub/sub)
>
> │
>
> WebSocket Gateway (Go)
>
> │
>
> ┌────────────┴────────────┐
>
> Web App Mobile App
>
> (WS client) (WS client)

  ---------------------- ------------------------------------------------
  **Latency target**     \< 500ms from provider event to client screen

  **WebSocket tech**     Go + gorilla/websocket --- handles 100k+
                         concurrent connections per pod

  **Odds change          Delta updates only --- only send changed
  strategy**             markets, not full snapshot

  **Client reconnect**   Exponential backoff + full state snapshot on
                         reconnect

  **Heartbeat**          Ping/pong every 15s --- dead connections
                         released immediately
  ---------------------- ------------------------------------------------

**6.2 Bet Acceptance Flow (\< 200ms SLA)**

> Client submits BetSlip
>
> │
>
> ▼
>
> API Gateway (JWT verify, rate limit)
>
> │
>
> ▼
>
> Bet Service (Go) ──► Check odds still valid (Redis)
>
> ──► Check market not suspended (Redis)
>
> ──► Validate stake vs limits (Risk Engine sync call)
>
> ──► Debit wallet (PAM sync call with distributed lock)
>
> ──► Write bet to PostgreSQL
>
> ──► Publish to Kafka: bets.placed
>
> ──► Return acceptance response to client
>
> *⚡ Distributed lock on wallet debit uses Redis SETNX with 500ms TTL
> to prevent double-spend without database-level locking overhead.*

**7. Security Architecture**

**7.1 Security Layers**

  ------------- --------------------- -------------------------------------
  **Layer**     **Control**           **Implementation**

  Edge          DDoS protection, IP   Cloudflare Enterprise + WAF rules
                reputation, rate
                limiting

  Transport     TLS 1.3 everywhere,   Cloudflare + cert-manager (K8s)
                no HTTP

  API Gateway   JWT validation, API   Kong + custom plugins
                key auth, rate limits

  Service Mesh  mTLS between all      Istio
                internal services

  Application   Input validation, SQL Zod schemas + Prisma parameterised
                injection prevention  queries

  Data at Rest  Encryption for PII    AWS KMS + PostgreSQL pgcrypto
                and financial records

  Secrets       No secrets in code or AWS Secrets Manager + Vault
                env files

  Access        RBAC for all admin    Custom RBAC + Casbin
  Control       functions

  Audit         Immutable audit log   Kafka → Elasticsearch (append-only
                for all financial     index)
                operations
  ------------- --------------------- -------------------------------------

**7.2 Authentication & Identity**

-   Players: email/phone + password, optional 2FA (TOTP), biometric on
    mobile

-   Admin staff: SSO via Okta/Auth0, mandatory 2FA, IP allowlist

-   Machine-to-machine: short-lived JWTs (15-min access, 7-day refresh
    rotation)

-   KYC: Smile Identity for ID document + selfie match (mandatory before
    first withdrawal)

-   Fraud signals: device fingerprinting (FingerprintJS Pro), velocity
    checks, geo-mismatch alerts

**7.3 Financial Security**

-   All wallet operations use database transactions with ACID guarantees

-   Double-entry accounting model --- every credit has a matching debit
    in the ledger

-   Withdrawal daily limits, velocity limits, and manual review
    thresholds

-   Segregated player funds --- operator funds never co-mingled with
    player balances

-   Full PCI-DSS scope reduction by tokenising all card data via
    Flutterwave/Stripe

**7.4 Anti-Fraud & Integrity**

-   Matched betting / arbitrage detection: flag accounts placing bets on
    both sides of a market

-   Bonus abuse detection: multi-account detection via device
    fingerprint + IP + payment method

-   Match fixing signals: Sportradar Fraud Detection Service (FDS)
    integration --- mandatory for licensed operators

-   Automated stake limiting on accounts flagged as \"sharp\" by the
    Risk Engine

-   Manual trader review queue for high-liability single bets above
    configurable threshold

**8. Compliance & Regulatory Architecture**

**8.1 Kenya (BCLB) Requirements**

  ---------------------- ------------------------------------------------
  **Company structure**  Locally registered private limited company (BRS)

  **Tax registration**   KRA PIN + VAT registration

  **Excise tax**         12.5% deducted on every stake --- must be built
                         into wallet flow

  **Withholding tax**    20% deducted on gross winnings --- automated at
                         settlement

  **Data residency**     Player PII must be stored in Kenya or within
                         approved regions

  **Responsible gaming** Self-exclusion, deposit limits, cooling-off
                         periods --- mandatory

  **Reporting**          Monthly transaction reports to BCLB ---
                         automated export required

  **AML**                Transactions \> KES 500,000 require enhanced due
                         diligence
  ---------------------- ------------------------------------------------

**8.2 Global / Multi-Jurisdiction Considerations**

-   Design the tax engine as a pluggable rule per jurisdiction ---
    different rates for different markets

-   GDPR compliance for EU players: right to erasure, data portability,
    consent management

-   Geoblocking: Cloudflare Workers to block access from unlicensed
    jurisdictions at edge

-   AML: FATF guidelines --- transaction monitoring, SAR filing
    capability built into Compliance context

-   Self-exclusion: must check against national self-exclusion registers
    where they exist (e.g. GAMSTOP for UK)

**8.3 Responsible Gaming**

-   Deposit limits (daily/weekly/monthly) --- player-set and
    operator-enforced

-   Reality checks: pop-ups after 60 minutes of continuous session

-   Loss limits and wager limits configurable per player

-   Self-exclusion: immediate, 24h, 30d, permanent --- cross-product
    (sportsbook + casino)

-   Cool-off periods: 24h lock-out available from player account
    settings

-   Problem gambling detection: ML model on betting patterns + session
    behaviour → auto-flags → human review

**9. Scalability & Multi-Region Design**

**9.1 Scaling Strategy (Phase-Based)**

  ------------ ---------------- ---------------------- --------------------
  **Phase**    **Target Load**  **Architecture**       **Infrastructure**

  Phase 1      \< 10,000 DAU    Modular monolith on    2 regions, RDS,
  (Launch)                      K8s                    managed Redis

  Phase 2      10k--100k DAU    Extract hot services   Read replicas, Redis
  (Growth)                      (Go)                   Cluster, Kafka

  Phase 3      100k--1M DAU     Full microservices     Multi-region
  (Scale)                                              active-active

  Phase 4      1M+ DAU /        Cell-based             Dedicated cells per
  (Global)     multi-market     architecture           regulated market
  ------------ ---------------- ---------------------- --------------------

**9.2 Database Scaling**

-   PostgreSQL: start with primary + 2 read replicas. Promote to Citus
    (horizontal sharding) at Phase 3

-   Shard key: player_id for wallet/bet tables. Event catalog sharded by
    sport/league

-   Redis: Redis Cluster (6 nodes minimum for production) --- odds data,
    session data, rate limiting

-   CQRS pattern: separate read and write models for the Catalog and
    Odds contexts --- enables independent scaling

-   Connection pooling: PgBouncer in front of all PostgreSQL instances
    --- max 200 server connections regardless of app pods

**9.3 High Availability**

  ---------------------- ------------------------------------------------
  **API Gateway**        Active-active across 2 AZs, health-check
                         failover \< 30s

  **Services**           Minimum 2 replicas per service, HPA on CPU +
                         custom metrics

  **PostgreSQL**         Multi-AZ RDS with automatic failover (\< 60s
                         RTO)

  **Redis**              Redis Cluster with replica per shard, Sentinel
                         for failover

  **Kafka**              3-broker cluster, replication factor 3,
                         min.insync.replicas 2

  **Cross-region**       AWS Route 53 health checks + failover routing to
                         secondary region

  **RTO / RPO**          Target RTO \< 5 minutes, RPO \< 30 seconds for
                         financial data
  ---------------------- ------------------------------------------------

**9.4 Performance Targets**

  ------------------- ------------- ------------- -----------------------
  **Endpoint**        **P50         **P99         **Throughput**
                      Latency**     Latency**

  Odds read (live)    \< 20ms       \< 50ms       50,000 req/s

  Bet acceptance      \< 150ms      \< 300ms      5,000 req/s

  Account balance     \< 30ms       \< 80ms       10,000 req/s

  Login               \< 200ms      \< 500ms      1,000 req/s

  WebSocket push      \< 100ms      \< 300ms      200k connections
  (odds)
  ------------------- ------------- ------------- -----------------------

**10. Observability & Monitoring**

**10.1 The Three Pillars**

  ---------------------- ------------------------------------------------
  **Metrics**            Prometheus + Grafana --- system metrics,
                         business KPIs (bets per second, GGR, active
                         sessions)

  **Logs**               Structured JSON logs → Filebeat → Elasticsearch
                         → Kibana

  **Traces**             OpenTelemetry SDK in all services → Jaeger ---
                         distributed trace for every request
  ---------------------- ------------------------------------------------

**10.2 Critical Business Alerts**

-   Odds feed latency \> 2s → PagerDuty P1 alert (affects live betting)

-   Bet acceptance error rate \> 1% → immediate on-call

-   Settlement job failures → immediate on-call + automatic retry with
    dead-letter queue

-   Wallet balance discrepancy detected → automatic freeze + alert

-   Kafka consumer lag \> 10,000 messages on any critical topic →
    scale-out trigger

-   Payment gateway error rate \> 5% → failover to secondary PSP
    automatically

**10.3 Financial Reconciliation**

Run nightly reconciliation jobs that cross-check: (1) sum of all player
wallet balances vs total deposits minus total withdrawals minus GGR, (2)
bets settled vs results received, (3) tax withheld vs BCLB liability.
Any discrepancy \> KES 1 triggers an alert and creates a manual review
ticket.

**11. DevOps, CI/CD & Deployment**

**11.1 Pipeline**

> Developer pushes to feature branch
>
> │
>
> ▼
>
> GitHub Actions: lint (ESLint/golangci-lint) + typecheck + unit tests
>
> │ (must pass to merge)
>
> ▼
>
> PR merged to main
>
> │
>
> ▼
>
> GitHub Actions: integration tests + build Docker image + push to ECR
>
> │
>
> ▼
>
> ArgoCD detects new image tag → deploys to STAGING
>
> │
>
> ▼
>
> Smoke tests + automated E2E (Playwright) on staging
>
> │
>
> ▼
>
> Manual approval gate (for production)
>
> │
>
> ▼
>
> ArgoCD: rolling deploy to PRODUCTION (zero downtime)

**11.2 Environment Strategy**

  ---------------------- ------------------------------------------------
  **Development**        Local Docker Compose --- all services + mocked
                         provider feeds

  **Staging**            Full K8s cluster, real provider sandbox
                         credentials, test payment gateway

  **Production**         Multi-AZ K8s, real credentials, Cloudflare in
                         front

  **Canary**             ArgoCD canary releases --- 5% traffic to new
                         version before full rollout
  ---------------------- ------------------------------------------------

**11.3 Database Migrations**

-   All schema changes via migration files (Prisma Migrate or Flyway for
    Go services)

-   Migrations must be backward-compatible for zero-downtime deploys
    (expand/contract pattern)

-   Never run destructive migrations (DROP COLUMN) without a deprecation
    cycle

-   Migration files version-controlled in Git --- reviewed in PR like
    code

**12. Disaster Recovery & Business Continuity**

  ---------------------- ------------------------------------------------
  **RTO (Recovery        \< 5 minutes for API tier, \< 15 minutes for
  Time)**                full platform

  **RPO (Data Loss)**    \< 30 seconds for financial transactions (Kafka
                         replication)

  **Backup frequency**   PostgreSQL: continuous WAL shipping + daily
                         snapshots to S3

  **Backup retention**   30 days rolling, plus monthly archives for 7
                         years (regulatory)

  **DR region**          AWS af-south-1 (Cape Town) primary → eu-west-1
                         (Ireland) failover

  **Runbook**            Documented step-by-step failover procedure,
                         tested quarterly

  **Game day exercises** Simulated region failure quarterly, chaos
                         engineering monthly
  ---------------------- ------------------------------------------------

**12.1 Incident Severity Levels**

  -------------- ------------------------------ ----------------------------
  **Severity**   **Definition**                 **Response SLA**

  P1 - Critical  Platform down, payments        \< 5 min response, \< 30 min
                 failing, odds feed dead        resolve

  P2 - High      Live betting degraded,         \< 15 min response, \< 2h
                 settlement delayed             resolve

  P3 - Medium    Single sport/market            \< 1h response, \< 8h
                 unavailable, slow queries      resolve

  P4 - Low       UI issues, non-critical        \< 4h response, next sprint
                 features broken
  -------------- ------------------------------ ----------------------------

**13. Phased Build & Go-to-Market Plan**

  ------------- -------------- -------------------------- ---------------------
  **Phase**     **Duration**   **Deliverable**            **APIs Active**

  Phase 0:      6 weeks        Monorepo, CI/CD, K8s       None (internal only)
  Foundation                   cluster, Auth, PAM, BCLB
                               company setup

  Phase 1:      10 weeks       Pre-match football         API-Sports,
  Sports MVP                   betting, M-Pesa payments,  Sportradar UOF, Smile
                               KYC, basic risk            Identity, Daraja

  Phase 2: Live 8 weeks        In-play betting, WebSocket LSports TRADE,
  Betting                      odds, cash-out, mobile app BetsAPI live

  Phase 3:      6 weeks        Virtual football, virtual  Kiron Interactive
  Virtuals                     horses, virtual dogs

  Phase 4:      8 weeks        Slots, crash games         Pragmatic, Spribe,
  Casino                       (Aviator/JetX), live       Evolution
                               casino tables

  Phase 5:      Ongoing        Second jurisdiction, new   Market-specific
  Expansion                    payment methods, expanded  additions
                               sports
  ------------- -------------- -------------------------- ---------------------

> *⚡ Start Phase 1 with API-Sports for match data (cheaper,
> dev-friendly) then migrate to Sportradar when volume justifies the
> commercial agreement. This saves significant cost during the prove-out
> period.*

**14. Infrastructure & API Cost Estimates (Monthly)**

  ------------------------- ---------------- ----------------------------
  **Item**                  **Provider**     **Estimated Monthly Cost
                                             (USD)**

  AWS EKS cluster (2 nodes) AWS              \$400--\$600

  RDS PostgreSQL Multi-AZ   AWS              \$300--\$500

  ElastiCache Redis Cluster AWS              \$200--\$400

  AWS MSK (Kafka)           AWS              \$300--\$500

  Cloudflare Business       Cloudflare       \$200/mo

  Sportradar UOF            Sportradar       \$2,000--\$8,000 (rev-share)
  (pre-match)

  LSports TRADE (live odds) LSports          \$1,500--\$5,000 (vol-based)

  Kiron Virtual Sports      Kiron            Rev-share (\~10--15% of
                                             virtual GGR)

  Pragmatic Play (slots)    Pragmatic        Rev-share (\~8--12% of
                                             casino GGR)

  Evolution Gaming (live    Evolution        Rev-share (\~10--15%)
  casino)

  Smile Identity (KYC)      Smile Identity   \$0.50--\$2.00 per
                                             verification

  Bulk Technologies SMS     Bulk        \$0.01--\$0.05 per SMS
                            Talking

  Total infra estimate      ---              \$5,000--\$16,000/mo +
  (launch)                                   rev-share
  ------------------------- ---------------- ----------------------------

> *⚠ Rev-share costs dominate at scale. Negotiate fixed monthly caps
> with providers once you can demonstrate volume. At \>\$500K GGR/month,
> fixed fees become more economical than percentage deals.*

**15. Architectural Non-Negotiables**

These are the principles that must never be compromised regardless of
time pressure or cost pressure:

-   Never store derived financial totals --- always compute from the
    ledger.

-   Never delete financial records --- soft-delete only, with full audit
    trail.

-   Never expose provider API keys to frontend clients --- ever.

-   Never apply tax logic in the frontend --- only in backend settlement
    service.

-   Never skip the odds freshness check at bet acceptance time --- use
    Redis TTL to invalidate stale odds.

-   Never co-mingle operator and player funds --- segregated accounts,
    enforced at code level.

-   Never bypass KYC for withdrawals --- even internal test accounts in
    production must comply.

-   Never accept a bet when market is suspended --- check Redis flag
    synchronously before debit.

-   All schema changes must be backward-compatible for zero-downtime
    deploys.

-   Every service must emit structured logs and traces --- no println
    debugging in production.

*FOUR (four.africa) • We ship reliable software --- fast.*

This document is confidential and intended for licensed operator use
only.

