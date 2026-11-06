// منصة مقاولون — a past project's pictures, in order (PORTFOLIO-GALLERY, 0365).

/**
 * The SQL for a project's every picture, in order, as a text[]: its cover (the project row's own `image_url`, ordinal
 * 1) and then `contractor_portfolio_photos` by ordinal. A project from before 0365, or one sent with one picture, is
 * `[cover]`. `alias` is the query's name for the `contractor_portfolio` row; the child table's policy asks that same
 * row, so the pictures are readable exactly when the project is. One indexed lookup per project (the primary key's
 * leading column), on the reads that show ONE project or a page of them, never on the gallery's grid.
 */
export const projectPhotosSql = (alias: string): string =>
  `ARRAY[${alias}.image_url] || coalesce((SELECT array_agg(x.image_url ORDER BY x.ordinal)
                                     FROM contractor_portfolio_photos x WHERE x.portfolio_id = ${alias}.id), '{}')`;

/** The column as node-postgres hands it back: a text[] arrives as a string[]. */
export const projectPhotos = (raw: unknown, cover: string): string[] =>
  Array.isArray(raw) && raw.length > 0 ? raw.map((u) => String(u)) : [cover];
