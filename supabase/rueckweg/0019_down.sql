-- 0019_down.sql — rollback of 0019_bauherr_moebel_varianten.sql (work plan 3.3).
-- Puts bauherr_felder() back to its 0018 body: the keys `hoehe` (rooms) and
-- `varianten` (furniture) of BauherrMoeblierung are stripped again. Stored
-- proposals with a size swap stay readable for the office; without the
-- released variants it refuses those entries (vorschlagPruefen).

begin;

create or replace function public.bauherr_felder(p_art text) returns text[]
language sql immutable set search_path = public as $$
  select case p_art
    when 'BauherrProjekt'     then array['project_id','name','adresse','status','phase','baubeginn','fertigstellung','hinweis']
    when 'BauherrTermin'      then array['project_id','titel','beginn','ende','status','art']
    when 'BauherrPlan'        then array['project_id','titel','plannummer','index','massstab','status','stand','datei','entscheidung_offen']
    when 'BauherrModell'      then array['project_id','titel','stand','datei']
    when 'BauherrMoeblierung' then array['project_id','titel','stand','aenderbar','raeume','moebel']
    when 'BauherrMoeblierung.raeume' then array['schluessel','name','geschoss','umriss']
    when 'BauherrMoeblierung.moebel' then array['id','raum','typ','name','kategorie','b','t','x','y','rot']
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

commit;
