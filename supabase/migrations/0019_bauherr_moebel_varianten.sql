-- 0019_bauherr_moebel_varianten.sql — W-1118-22 stage 2 (work plan 3.3): the
-- client swaps furniture sizes and sees the furniture in 3D.
--
-- Changes against 0018 (bauherr_felder() only; catalogue, sources and the
-- trigger records_bauherr stay as they are):
--   - BauherrMoeblierung.raeume gets `hoehe`: the top of the room floor in
--     model metres, so the portal stands the furniture into the GLB of the BIM
--     studio (110-05) at the right storey;
--   - BauherrMoeblierung.moebel gets `varianten`: one text "typ|name|b|t;…"
--     with the sizes of the piece's catalogue family (moebel.js
--     MOEBEL_VARIANTEN). The client's proposal stays the one text `vorschlag`
--     (an entry may now carry a sixth element, the new type id); the office
--     takes a size swap only when it names a variant of THIS released list
--     (bauherrMoeblierung.vorschlagPruefen) — nothing new is trusted here.
-- Neither key is a forbidden field (fees, notes, prices, origin).
-- The same lists live in packages/nova-core/src/lib/bauherrProjektion.js
-- (tests/unit/bauherr-11001.test.js reads the newest definition and compares
-- them key for key).
--
-- Without this migration the database strips both keys: the portal then shows
-- no size bar and no 3D furniture view, moving and turning work as in stage 1.
--
-- Depends on 0018. Rollback: supabase/rueckweg/0019_down.sql.
-- NOT applied to any database by this commit (apply only on the owner's word).

create or replace function public.bauherr_felder(p_art text) returns text[]
language sql immutable set search_path = public as $$
  select case p_art
    when 'BauherrProjekt'     then array['project_id','name','adresse','status','phase','baubeginn','fertigstellung','hinweis']
    when 'BauherrTermin'      then array['project_id','titel','beginn','ende','status','art']
    when 'BauherrPlan'        then array['project_id','titel','plannummer','index','massstab','status','stand','datei','entscheidung_offen']
    when 'BauherrModell'      then array['project_id','titel','stand','datei']
    when 'BauherrMoeblierung' then array['project_id','titel','stand','aenderbar','raeume','moebel']
    when 'BauherrMoeblierung.raeume' then array['schluessel','name','geschoss','umriss','hoehe']
    when 'BauherrMoeblierung.moebel' then array['id','raum','typ','name','kategorie','b','t','x','y','rot','varianten']
    when 'BauherrKosten'      then array['project_id','titel','stufe','stand','summe_netto','summe_brutto','gruppen','hinweis']
    when 'BauherrKosten.gruppen' then array['kg','bezeichnung','betrag_netto','betrag_brutto']
    when 'BauherrDokument'    then array['project_id','titel','kategorie','datum','datei','entscheidung_offen']
    when 'BauherrBemusterung' then array['project_id','titel','raum','gewerk','frist','status','optionen','entscheidung_offen']
    when 'BauherrBemusterung.optionen' then array['schluessel','titel','beschreibung','mehrkosten_brutto']
    when 'BauherrFoto'        then array['project_id','titel','datum','datei','bemerkung']
    when 'BauherrRechnung'    then array['project_id','nummer','titel','datum','betrag_netto','betrag_brutto','faellig_am','status','datei']
    when 'BauherrBeteiligter' then array['project_id','titel','personen']
    when 'BauherrBeteiligter.personen' then array['name','rolle','firma','email','telefon']
    when 'BauherrAntwort'     then array['project_id','bezug_id','frage','antwort']
    when 'BauherrRueckmeldung' then array['project_id','bezug_id','bezug_entity','art','option','text','vorschlag','zeitpunkt']
    when 'BauherrUpload'      then array['project_id','titel','datei','groesse_bytes','mime','text','zeitpunkt']
    else array[]::text[]
  end
$$;
