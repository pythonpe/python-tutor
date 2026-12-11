# Funciones

Una función reúne instrucciones. Declárala con def, su nombre, paréntesis y dos puntos. Su bloque lleva cuatro espacios de sangría.

Los parámetros son los nombres que recibe la función. Al llamarla, pasas valores entre paréntesis: doble(4) entrega 4 al parámetro numero.

return devuelve un resultado para usarlo después. print() lo muestra. Definir una función no la ejecuta: necesitas llamarla.

```python
def sumar(a, b):
    return a + b

resultado = sumar(2, 3)
print(resultado)
```

> [!TIP]
> Una función puede trabajar con diferentes valores. Usa sus parámetros en lugar de devolver siempre un resultado fijo.
