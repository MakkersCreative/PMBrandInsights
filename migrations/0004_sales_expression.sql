ALTER TABLE event_sales ADD COLUMN expression TEXT CHECK(expression IS NULL OR expression IN ('blanco','reposado'));
-- Bottle products already identify their expression. Earlier drinks remain unknown.
UPDATE event_sales SET expression=product WHERE product IN ('blanco','reposado');
