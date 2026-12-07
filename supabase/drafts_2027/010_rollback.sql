-- HYPERADAR 2027 — ROLLBACK της 010. Επαναφέρει τον έλεγχο τύπων εταιρικών αρχείων (ΜΟΝΟ αν δεν υπάρχουν PDF/Word/Excel).
drop function if exists hyperadar_persona_slot(uuid, uuid, text, integer, timestamptz);
drop function if exists hyperadar_can_read_study_for(uuid, uuid, uuid);
drop table if exists hyperadar_persona_creations;
delete from hyperadar_settings where key = 'personas';
update hyperadar_settings set value = value - 'approved' where key = 'queue';
do $$ begin
  if not exists (select 1 from hyperadar_corporate_docs where kind in ('pdf','docx','xlsx')) then
    alter table hyperadar_corporate_docs drop constraint if exists hyperadar_corporate_docs_kind_check;
    alter table hyperadar_corporate_docs add constraint hyperadar_corporate_docs_kind_check check (kind in ('text','csv','markdown','json'));
  end if;
end $$;
