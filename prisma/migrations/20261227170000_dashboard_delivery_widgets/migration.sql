-- ADR-0097 / 25_dashboards.md BR-15: delivery widgets on dashboards (DSH-2).
-- Additive only: three enum values. Their options are stored in the existing
-- "dashboard_widgets"."filter" JSON, validated per type by the application,
-- so no column is added.

-- AlterEnum
ALTER TYPE "DashboardWidgetType" ADD VALUE 'THROUGHPUT';
ALTER TYPE "DashboardWidgetType" ADD VALUE 'CYCLE_TIME';
ALTER TYPE "DashboardWidgetType" ADD VALUE 'DELIVERY_ROLLUP';
