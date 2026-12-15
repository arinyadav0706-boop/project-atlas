-- ADR-0072 §1: a LIST card's own order. Nullable, so every existing card
-- keeps "recently updated" (25_dashboards BR-13).
ALTER TABLE "dashboard_widgets" ADD COLUMN "sort" "SavedViewSort";
