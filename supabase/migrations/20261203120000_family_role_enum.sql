-- D-041 F1 (1/2): añadir valor family al enum. Debe ir solo en su migración
-- porque Postgres no permite usar el valor nuevo en la misma transacción.

alter type public.school_role add value if not exists 'family';
