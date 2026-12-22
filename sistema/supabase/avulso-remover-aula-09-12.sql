-- Uso único: a aula de segunda 07/12 foi dada, então a remarcação para quarta 09/12 está sobrando.
-- Remove só essa remarcação. As de 14, 21 e 28/12 continuam.
delete from lesson_moves
 where from_date = date '2026-12-07'
   and to_date = date '2026-12-09'
   and to_start = time '14:00'
returning to_char(from_date, 'DD/MM') as era, to_char(to_date, 'DD/MM') as removida;
