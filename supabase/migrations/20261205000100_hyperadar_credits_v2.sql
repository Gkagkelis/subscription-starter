-- Hyperadar πιστώσεις v2: μηνιαία περίοδος ανανέωσης + 3 δωρεάν έρευνες δοκιμής
alter table hyperadar_credits add column if not exists period_start date not null default current_date;
alter table hyperadar_credits alter column credits set default 3;
-- Το service role γράφει· οι χρήστες μόνο διαβάζουν τα δικά τους (policies από v1)
