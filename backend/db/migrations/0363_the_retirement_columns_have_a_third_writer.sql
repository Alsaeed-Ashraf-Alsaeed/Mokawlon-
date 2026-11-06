-- Up Migration

-- 0363 — rev11's FEATURE REVIEW 26, F-1 (comments only): 0362 is a third writer of the licence retirement columns.
--
-- 0362 marks, at the approval a lapsed licence blocks, a property paused in a run that has since ended: `licence_retired_at`
-- = now(), `licence_retired_expiry` = the licence's expiry it holds then. The catalogue's comments on both columns (0323,
-- as 0350 restated them) name two writers, the sweep (0226) and the loader (0322); they are restated here, 0350's text
-- otherwise word for word, with the third.
--
-- AND A CORRECTION of 0362's header, which is pushed and not edited: it says «عقاراتي» reads the mark as retired for its
-- licence. Nothing reads it. Neither core, the API, the site nor the app selects either column (0080: absent from every
-- model); the mark's one reader is the next approval, which switches a marked advertisement back on (0350).

COMMENT ON COLUMN properties.licence_retired_at IS
  'When the advertisement was switched off for its licence; NULL if it never was, or once it is switched on again. '
  'Written by the hourly sweep (0226) when a shown advertisement''s licence lapsed, by the migration''s loader '
  '(0322) for one it moved over switched off because its licence was incomplete (flagged licence_incomplete in the '
  'load''s report), and by the approval (0362) of one paused in a run that had ended whose licence blocks the '
  'switch-on. Cleared by trg_properties_publish at any switch-on (0350). Completing or renewing the licence is '
  'an edit, which goes back for review, and its approval switches the advertisement back on once the licence is '
  'complete and current (property_review, 0350): that approval is the mark''s one reader, and no model shows it.';
COMMENT ON COLUMN properties.licence_retired_expiry IS
  'The licence expiry the advertisement held when it was switched off; NULL once it is switched on again (0350). From '
  'the sweep (0226), the date that lapsed. From the loader (0322), whatever the advertisement held, which is NULL or a '
  'date still to come when the missing term was the number or a broker''s FAL number, and is then not why it is off: '
  'property_licence_complete() is. From the approval (0362), the expiry it held at that approval.';
