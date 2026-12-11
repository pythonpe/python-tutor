# Bucles

Un bucle repite un bloque de instrucciones. for recorre una secuencia de valores. range(1, 4) produce 1, 2 y 3: el límite final no se incluye.

while repite mientras una condición sea verdadera. Actualiza la variable de la condición dentro del bloque para que el bucle termine.

Un acumulador empieza con un valor, por ejemplo total = 0, y lo actualizas en cada repetición. La sangría distingue lo que se repite de lo que sucede una sola vez después del bucle.

```python
for paso in range(1, 4):
    print("Paso", paso)
print("Listo")
```

[Recorrido](../walkthroughs/bucles.json)

> [!TIP]
> Usa cuatro espacios dentro del bucle. Si un while no termina, pulsa Detener ejecución y revisa cómo cambia su condición.
