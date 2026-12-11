# Listas y diccionarios

Una lista guarda valores en orden, entre corchetes: frutas = ["manzana", "pera"]. El primer elemento tiene índice 0; frutas[1] es "pera".

append() añade un valor al final de una lista. len() cuenta sus elementos y un for permite recorrerlos.

Un diccionario asocia claves con valores, entre llaves: persona = {"nombre": "Ada", "edad": 20}. Consulta o actualiza un dato usando su clave: persona["edad"] = 21.

```python
colores = ["rojo", "azul"]
colores.append("verde")
print(colores[0])

libro = {"titulo": "Python", "paginas": 100}
print(libro["titulo"])
```

[Recorrido](../walkthroughs/listas-diccionarios.json)

> [!TIP]
> Las listas usan posiciones desde 0. Los diccionarios usan claves. Un índice o una clave inexistente produce un error.
