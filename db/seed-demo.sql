-- OPTIONAL DEVELOPMENT-ONLY fixtures. DO NOT run on production.
-- All fixtures are explicitly marked is_demo=true; no piece here is an actual sale.
-- Run after EF migrations: psql "$DATABASE_URL" -f db/seed-demo.sql
INSERT INTO products (
    slug, title, summary, description, category, wood_species, finish, dimensions,
    status, price_cents, inventory_quantity, image_url, is_published, is_demo, sold_at
) VALUES
('walnut-dining-table-study', 'Walnut Dining Table — Design Study',
 'An open, sculptural table design with a rich walnut grain and clean joinery.',
 'Illustrative portfolio study, not a completed client commission.',
 'Tables', 'Walnut', 'Natural satin', '700 × 700 mm top',
 'available', NULL, 0, '/portfolio/walnut-table-study.webp', true, true, NULL),
('walnut-monitor-stand-study', 'Walnut Monitor Stand — Design Study',
 'A streamlined walnut desktop riser with an open shelf and refined details.',
 'Illustrative portfolio study, not a physical product currently available.',
 'Desk Accessories', 'Walnut', 'Natural satin', '900 × 200 mm',
 'available', NULL, 0, '/portfolio/walnut-monitor-stand-study.webp', true, true, NULL),
('end-grain-board-study', 'End-Grain Board — Design Study',
 'A patterned cutting-board concept combining richly contrasting hardwoods.',
 'Illustrative design study; sold status here is only for catalog layout demonstration.',
 'Cutting Boards', 'Walnut / Bloodwood', 'Natural oil', 'Custom dimensions',
 'sold', NULL, 0, '/portfolio/end-grain-board-study.webp', true, true, now())
ON CONFLICT (slug) DO UPDATE SET
    title = EXCLUDED.title,
    summary = EXCLUDED.summary,
    description = EXCLUDED.description,
    category = EXCLUDED.category,
    wood_species = EXCLUDED.wood_species,
    finish = EXCLUDED.finish,
    dimensions = EXCLUDED.dimensions,
    status = EXCLUDED.status,
    price_cents = EXCLUDED.price_cents,
    inventory_quantity = EXCLUDED.inventory_quantity,
    image_url = EXCLUDED.image_url,
    is_published = EXCLUDED.is_published,
    is_demo = EXCLUDED.is_demo,
    sold_at = EXCLUDED.sold_at;
