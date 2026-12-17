-- Approved data-model addition: a human-readable place for where the meeting was held (e.g. "Andheri West, Mumbai"),
-- looked up on the rep's phone from the GPS fix and saved next to start_lat / start_lng. Nullable: GPS may be denied.
alter table meetings add column start_place text check (start_place is null or char_length(start_place) <= 200);
