# DinoCaza AR · Dino Park Arequipa

Web app de realidad aumentada: el visitante recorre las 5 zonas de Dino Park, encuentra dinosaurios 3D animados sobre la cámara del celular, pelea, los captura con la **Dinoesfera de ámbar**, aprende con fichas por edad y gana premios canjeables en caja.

**Grupo 03 · Innovación y Emprendedurismo · UCSM 2026**
Mateo Jesus Flores Gutierres · Eduardo Adriano Heracles Del Mar · Adriano Alessio Sanchez Velasquez

---

## 1. Cómo probarla

### En tu computadora
```bash
cd dinocaza-ar
python -m http.server 8000
```
Abre `http://localhost:8000`. En la PC funciona con la webcam (o en modo parque 3D) y se mira alrededor arrastrando con el mouse.

> No abras `index.html` con doble clic: algunos navegadores bloquean la cámara en `file://`.

### En el celular (cámara + giroscopio)
La cámara y los sensores de movimiento **solo funcionan con HTTPS**. La forma más rápida es publicarla gratis:

- **GitHub Pages:** sube la carpeta a un repositorio → *Settings → Pages → Deploy from branch (main / root)*. Te da una dirección del tipo `https://usuario.github.io/dinocaza-ar/`.
- **Netlify Drop:** entra a `app.netlify.com/drop` y arrastra la carpeta.

Luego abre la dirección en el celular (Chrome en Android o Safari en iPhone), acepta la cámara y el movimiento, y opcionalmente toca *Agregar a pantalla de inicio*: queda instalada como app y funciona **sin internet** después de la primera carga, para las zonas con poca señal (hallazgo de E1 y E5).

### QR para los letreros del parque
Abre `qr-zonas.html` (en tu dirección publicada), pega la URL pública y genera los 6 QR (entrada + 5 zonas). Al escanearlos con la cámara normal del celular, la app abre directamente esa zona. En *Ajustes → Validar zonas con QR* se exige el QR para explorar.

---

## 2. Qué incluye

| Área | Detalle |
|---|---|
| **AR real** | Video de la cámara trasera de fondo, dinosaurio anclado al mundo con el giroscopio, sombra de contacto sobre el piso real, flecha guía si el dino está fuera de pantalla, botón para recentrar. Sin cámara: parque 3D con plaza de sillar, araucarias y los volcanes Misti, Chachani y Pichu Pichu. |
| **15 especies 3D** | Modelos procedurales con esqueleto y piel deformable (skinning): T. rex, Triceratops, Spinosaurus, Brachiosaurus, Velociraptor, Stegosaurus, Ankylosaurus, Parasaurolophus, Dilophosaurus, Baryonyx, Carnotaurus, Pteranodon, Quetzalcoatlus, Dimorphodon, Plesiosaurus. |
| **Animaciones** | Respirar, mirar, caminar, rugir, preparar ataque, morder, recibir golpe, esquivar, ataque especial, agotarse, desmayarse, huir, aparecer desde el suelo, volar y nadar. Variante **dorada** (1 de 20; 1 de 12 al atardecer). |
| **Peleas** | Tiempo real. Atacas tocando cuando el anillo coincide (crítico / bien / roce). El enemigo avisa con un **"!" rojo** y hay que esquivar en el último momento (esquiva perfecta = energía + contraataque). Ataque especial con energía. Tipos: Herbívoro > Carnívoro > Volador > Acuático > Herbívoro. |
| **Dificultad** | Una sola, igual para todos: equilibrada para niños y adultos. |
| **Captura** | Toque único (hallazgo E2) o deslizar hacia arriba. Calidad Bien / Genial / Excelente según el anillo, 3 sacudidas de la esfera, el dinosaurio puede escapar o huir. Helecho dorado x1.5. |
| **Fichas educativas** | Texto niño / adulto (hallazgo E4), medidas reales, dato curioso, ventajas de tipo y pregunta con premio. |
| **Recompensas** | XP y niveles con títulos, Dino-monedas, medallas, tienda de objetos y **premios reales** con código + QR validable en caja. |

### Modelos 3D profesionales (.glb)
T. rex, Triceratops, Velociraptor, Stegosaurus y Parasaurolophus usan los modelos animados del **Animated Dinosaur Pack de Quaternius** (licencia **CC0**: uso libre, sin pedir permiso). Están en `models/` y traen animaciones de quieto, caminar, correr, atacar, saltar y morir, que el juego usa para aparecer, pelear, recibir golpes, quedar agotado y huir. Las demás especies siguen con el modelo generado por código hasta que se les agregue un archivo.

**Agregar o cambiar un modelo:**
1. Descarga el modelo en formato **glTF Binary (.glb)**, idealmente de menos de 5 MB y menos de 30 000 triángulos (Sketchfab con licencia CC0/CC-BY, Quaternius, Poly Pizza o hecho en Blender).
2. Ponlo en `models/`, por ejemplo `models/Spinosaurus.glb`.
3. Añade una línea en `DC.MODEL_FILES` al final de `js/data.js`:
   ```js
   spinosaurus: { file: 'models/Spinosaurus.glb' },
   ```
   Opcional: `rotY: Math.PI` si el modelo mira hacia atrás, y `clips: { attack: 'NombreDeSuAnimacion' }` si sus animaciones no se llaman *idle / walk / run / attack / death / jump*.
4. Si la licencia es CC-BY, agrega el autor en `DC.MODEL_CREDIT`.

La acción `.github/workflows/fetch-models.yml` vuelve a descargar los modelos de Quaternius si se borran (pestaña *Actions → Descargar modelos 3D → Run workflow*).

### Dinosaurios especiales
- **Colores:** cualquier especie puede salir **Plateada** (1 de 12), **Dorada** (1 de 25; casi el doble desde las 4 p. m.) o en gema: **Rubí, Zafiro, Esmeralda o Amatista** (1 de 40 cada una). Son más fuertes, brillan con un aura y dan más monedas.
- **Únicos (8):** Tricera Glaciar, Parasauro Coral, Stego Esmeralda, Raptor Neón, Spino Abisal, Ptera Aurora, Brachio Nube y Rex Volcán. Cada jugador puede atrapar cada uno una sola vez y **cada uno da un helado gratis** (código QR para la heladería). Con los 8 se gana un peluche dorado.

### Premios reales (código + QR validable en caja)
Canchita gratis (ruta de 5 zonas o 350 monedas), juego gratis (3.ª visita o 700 monedas), helado (cada único), peluche (10.ª visita o 2500 monedas), sticker, foto impresa, 20 % en la entrada y entrada gratis (álbum completo).

### Redes de captura
Red (x1), **Red reforzada** (x1.6) y **Red dorada** (x2.4). El explorador lanza la red: vuela girando, cae y envuelve al dinosaurio, que forcejea 3 veces; si aguanta, se cierra en un fardo atado. Al acertar, la tapa se abre, el rayo atrapa al dinosaurio, se cierra y la esfera se sacude con el botón parpadeando.

### Mapa 3D
El inicio es una isla 3D con los 5 hábitats (valle, bosque, laguna, cumbre y volcán) y dinosaurios paseando. Se gira con el dedo y se toca un hábitat o su marcador para explorarlo.

La dificultad es **la misma para todos** (equilibrada para niños y adultos).

## 3. Mecánicas para que la gente vuelva

1. **Intentos limitados:** 6 redes por visita (+1 por cada visita anterior, hasta +5). Con monedas se compran máx. 6 más por visita.
2. **Pasaporte Jurásico:** un sello por cada día distinto de visita. Premios en las visitas 2, 3, 5, 8 y 10 (huevo, bebida gratis, 20 % en la próxima entrada, peluche).
3. **Especies que se desbloquean con visitas:** Brachiosaurus desde la 2.ª visita, **T. rex desde la 3.ª**.
4. **Calendario:** Spinosaurus solo de viernes a domingo, Quetzalcoatlus solo fines de semana, Carnotaurus martes/jueves/sábado, Dimorphodon desde las 2 p. m. Para completar el álbum hay que volver en otros días.
5. **Huevos:** se ganan en peleas y **eclosionan en la próxima visita**, favoreciendo especies que te faltan.
6. **Equipo que se cansa:** la vida no se recupera del todo en el día; se cura por completo al volver.
7. **Misiones diarias** (3 por visita), ruta del tesoro de 5 zonas con código de premio y álbum completo = entrada gratis.

> **Modo presentación** (Ajustes): simula la próxima visita (+1 día), da redes y monedas, y abre el **Panel Dino Park** con las métricas del Lean Canvas (North Star: % de rutas completadas).

## 4. Estructura

```
index.html            App (una sola página)
css/styles.css        Estilos
js/data.js            Especies, zonas, dificultad, misiones, premios, textos
js/store.js           Progreso, visitas, pasaporte, huevos, misiones, códigos
js/audio.js           Sonidos sintetizados (sin archivos) y vibración
js/models.js          Modelos 3D procedurales y animaciones
js/fx.js              Partículas y efectos
js/ar.js              Cámara, giroscopio, escena 3D, entorno, retratos
js/map3d.js           Mapa 3D de la isla con los 5 hábitats
js/ui.js              Pantallas: mapa, álbum, equipo, pasaporte, premios, ajustes, panel
js/encounter.js       Encuentro, pelea, captura, QR y modo foto
js/main.js            Arranque
sw.js, manifest       App instalable y modo sin internet
vendor/               Three.js r128, GLTFLoader, SkeletonUtils y generador de QR (copia local)
models/               Dinosaurios animados .glb (Quaternius, CC0)
qr-zonas.html         Hoja imprimible de QR para los letreros
```

El progreso se guarda en el navegador de cada visitante. Para producción, el siguiente paso es un backend que sincronice cuentas y alimente el panel del parque con todas las visitas.

## Modo paseo (estilo Pokémon GO)

- **Salir a caminar** (inicio): tu avatar recorre el parque en 3D. En el parque usa el **GPS** (botón del mapa, se calibra en la entrada); en PC/proyector usa el **joystick**, **WASD/flechas** o toca el suelo.
- Mientras caminas aparecen los **puestos** (canchita, helados, comida rápida, jugos, tienda de peluches, fotos), los **juegos infantiles**, el **área de parrillas** y la **zona de realidad virtual**. Cada lugar nuevo da +15 monedas y, si tienes un premio de ese puesto, puedes mostrar el QR ahí mismo.
- Los **dinosaurios salvajes** aparecen alrededor del avatar según el hábitat más cercano: acércate o tócalos para atraparlos.
- Las **réplicas reales** del parque (haz dorado) son **jefes**: se escanean con la cámara y, si se reconocen, empieza una pelea de jefe (más vida, sin captura, premio grande). Vencer a los 5 da un juego gratis.

### Reconocimiento de réplicas

`js/vision.js` usa MobileNet (TensorFlow.js) y compara la cámara con fotos de referencia de cada estatua. Para entrenarlo: **Ajustes → Entrenar réplicas del parque**, tomar 4–8 fotos de cada réplica real desde distintos ángulos y **Exportar**; guardar el archivo como `replicas/referencias.json` para que todos los celulares las reconozcan. El triceratops funciona sin entrenamiento (ImageNet ya conoce la clase). Necesita internet la primera vez para descargar el modelo.

> Las posiciones de lugares y réplicas (`DC.PARK`, `DC.PLACES`, `DC.REPLICAS` en `js/data.js`) son ilustrativas: ajústalas al plano real de Dino Park.


## Versión 5 · Navidad Jurásica (minimalista)

- **Crear usuario**: nombre, edad y **avatar personalizable** (gorro navideño, safari, lana o gorra; colores de polera, pantalón, piel y cabello) con vista previa 3D. Al terminar entras directo al parque caminando.
- **El paseo es la pantalla principal.** El mapa 3D del menú es solo para mirar: los dinosaurios **solo aparecen dentro de los 5 hábitats**, así que hay que caminar hasta ellos (una flecha dorada guía al siguiente hábitat; "Ir caminando" desde el mapa lleva al avatar solo).
- **Ambiente navideño**: nieve, gran árbol de Navidad con estrella en la punta, regalos, faroles de bastón de caramelo con coronas y árboles con luces. También nieva en los encuentros.
- **Especiales navideños** (Santa Rex, Tricera Reno, Raptor Duende, Stego Nevado, Parasauro Villancico, Ptera Estrella): llevan gorros, astas o estrella, son muy raros (7 % por encuentro en su hábitat, **máximo 1 por visita**) y más difíciles de capturar. Con los 6: +1500 Dino-puntos y un peluche.
- **Dino-puntos y dificultad**: se ganan capturando, venciendo jefes y completando rutas, con **límite de 400 por día**. Los premios grandes (helado 700, juego 1100, foto 1600, peluche 3200) requieren varias visitas. Menos esferas por visita (6) y compra limitada (4).

## Versión 6 · Gráficos

- **Parque 3 veces más grande** con **7 hábitats** distintos: Valle (pradera con flores y cercas), Bosque (selva densa, helechos, hongos y luciérnagas), Laguna (agua animada, juncos, nenúfares y muelle), Cumbre (mesetas de roca por capas, mirador y nidos), Guarida (volcán con lava animada, humo y chispas), **Desierto de los Fósiles** (dunas, cactus y un esqueleto gigante) y **Glaciar Navideño** (hielo, iglú, muñecos de nieve, trineo y aurora).
- Cielo con degradado y sol, nubes, volcanes de Arequipa al fondo, terreno pintado por bioma, caminos empedrados, plaza con mosaico y árbol de Navidad gigante con guirnalda.
- Vegetación instanciada (miles de pastos, flores y árboles) que se mece con el viento.
- **Avatar nuevo** estilo chibi con contorno: chaleco de explorador, mochila, cara expresiva; anima caminar, correr (joystick al borde o Shift), respirar, parpadear y mirar alrededor.
- **Dinosaurios con comportamiento**: pastan, caminan levantando polvo, se dan vuelta y rugen cuando te acercas. Las réplicas del parque se ven como estatuas de piedra sobre pedestal. El Brachiosaurus usa un modelo animado (Apatosaurus de Quaternius).
- El **mapa del menú** es la misma escena vista desde arriba (arrastrar para mover, rueda o pellizco para acercar).
- Los **encuentros** se ambientan según el hábitat (nieve y árboles navideños en el glaciar, dunas y cactus en el desierto, lava en la guarida…).


## Versión 7 · Red de captura y AR que no se pierde

- **Adiós esferas: el explorador captura con una red.** Vuela girando, se abre, cae y envuelve al dinosaurio como una cúpula con pesas; el dinosaurio forcejea 3 veces ("Sujeto… ¡Casi! ¡Atrapado!") y la red se cierra en un fardo que va a la mochila. Si falla, el dinosaurio rompe la red. Hay red normal, reforzada (azul) y dorada.
- **AR más fácil de seguir:** el dinosaurio aparece casi al frente, un **radar** muestra hacia dónde está, el botón **"Traer al frente"** gira el mundo para ponerlo delante, y si lo pierdes más de 5 s se trae solo. El giroscopio tiene suavizado independiente de los FPS y una luz de relleno desde la cámara evita contraluces.
- **Modo presentación protegido con PIN** (personal del parque) para que nadie se sume puntos, redes o premios.
