# OptiFreight — AI-Based Global Freight & Multimodal Transportation Optimization System

A **Global Supply Chain Management (GSCM) control tower** for international, multimodal freight. OptiFreight runs every
order from intake to delivery (customs, landed cost, routing, documents, trade finance, tracking). On top of that it
adds a set of **supply-chain planning and decision-support tools**. Each tool computes its answer from a visible
formula and editable assumptions.

> Experiential Learning project, Global Supply Chain Management, RV College of Engineering (2026–27).
> Full report: [`report/OptiFreight_GSCM_Report.pdf`](report/OptiFreight_GSCM_Report.pdf)

---

## What's inside

| Area | Module | GSCM concept |
|---|---|---|
| **Control tower** | Overview · KPI Control Tower | SCOR (Plan–Source–Make–Deliver–Return), OTIF, perfect order, cycle time, cash-to-cash, cost-to-serve, CO₂ |
| **Plan & execute** | Plan Order · Orders · Order Pipeline | Order intake, Incoterms 2020, HS codes, end-to-end flow |
| **Exceptions** | Customs Desk · Trade Finance | Trade compliance (denied-party / sanctions screening), Letters of Credit (UCP 600) |
| **Supply chain planning** | Global Sourcing | Risk-adjusted **total landed cost** (China vs Vietnam vs India vs Mexico) |
| | Inventory Planner | EOQ, safety stock, reorder point, inventory–transportation trade-off by mode |
| | Bullwhip Simulator | 4-tier bullwhip effect, value of information sharing (Lee et al., Chen et al.) |
| | Supplier Risk | Weighted multi-factor risk scorecard + live customs-hold factor |
| | Tariff & FX Shock | Re-prices live orders under tariff/currency shocks, re-runs the sourcing decision |
| **Optimize & analyze** | Freight Crisis Room | Disruption response: sea vs air vs multimodal vs rerouting under deadline & budget |
| | Route Optimizer | Multi-criteria multimodal routing (cost · time · CO₂ · reliability), Pareto check |
| | Network Map · Analytics · Trade Tools | Lanes, trade value, duty & tax, mode split, landed-cost calculator |
| **Assistant** | Ask OptiFreight | Natural-language Q&A over live orders, KPIs and supply-chain concepts |

Scenarios and parameters are **clearly labelled as illustrative**. Nothing is presented as live carrier or market data.

## Run it

Requirements: **Docker Desktop**.

```bash
docker compose up -d --build
```

Open **http://localhost:8080** after about 30–60 s, once all functions show *up*.

Load the demo data set (18 international orders per run; Windows PowerShell):

```powershell
powershell -ExecutionPolicy Bypass -File seed-demo.ps1
```

Stop: `docker compose down` (add `-v` to also wipe the data).

### A 5-minute demo

1. **Overview → KPI Control Tower**: supply-chain KPIs computed from every order.
2. **Plan Order**: place an order and watch it flow through customs, booking, documents and tracking.
3. **Global Sourcing**: China wins on risk-adjusted landed cost.
4. **Tariff & FX Shock**: click *Preset: +25% tariff on China*. Affected orders are re-priced and the system recommends switching to India.
5. **Freight Crisis Room**: pick *Port congestion*. Multimodal sea–rail is the only option that meets both the deadline and the budget.
6. **Bullwhip Simulator**: toggle *Share customer demand information* and watch the factory's amplification collapse.

## Tech

Browser dashboard (HTML/CSS/JS, Leaflet maps), Node.js/Express back-end functions, PostgreSQL, RabbitMQ and nginx,
all containerised with Docker Compose. API details are in [`docs/API.md`](docs/API.md) and the system design is in
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Team

Ayush K Kalagond (1RV23ME029) · Kunal Raj (1RV23ME059) · Prajwal C S (1RV23IS085).
Guide: Dr. Ramaa A, Associate Professor, Dept. of IEM, RVCE.
