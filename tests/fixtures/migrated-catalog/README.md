# Catálogo de prueba para la migración

Esta copia contiene los archivos publicados del catálogo v2 `direct-2` de
`python-tutor-content`, en el commit `6b6f77da4557c389cc8d9b93585710079998900a`.
Conserva los identificadores que usa `tests/migrated-catalog.spec.js` para
comprobar la recuperación de progreso e historial. Los SVG se sirven con los
mismos bytes y huellas del índice.

Para reconstruir la copia desde la raíz de este repositorio:

```sh
fixture_dir=tests/fixtures/migrated-catalog
mkdir -p "$fixture_dir"
git -C ../python-tutor-content archive 6b6f77da4557c389cc8d9b93585710079998900a \
  public/catalog.json public/topics public/exercises public/assessments \
  public/icons public/walkthroughs |
  tar -x --strip-components=1 -C "$fixture_dir"
```
