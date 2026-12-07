-- HYPERADAR 2027 — ROLLBACK της 007 (εταιρικά δεδομένα). Σβήνει ΜΟΝΟ ό,τι πρόσθεσε η 007 (μαζί με τα ανεβασμένα εταιρικά κείμενα).
drop function if exists hyperadar_study_for_export(uuid, uuid);
drop function if exists hyperadar_memory_search(uuid, uuid, text, integer);
drop function if exists hyperadar_corporate_list(uuid);
drop function if exists hyperadar_corporate_delete(uuid, uuid);
drop function if exists hyperadar_corporate_add(uuid, uuid, text, text, integer, text, text[], integer, integer, bigint);
drop table if exists hyperadar_corporate_chunks;
drop table if exists hyperadar_corporate_docs;
delete from hyperadar_settings where key = 'corporate_limits';
