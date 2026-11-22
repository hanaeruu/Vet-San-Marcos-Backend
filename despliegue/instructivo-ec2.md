# Publicar React, Express y Swagger en la EC2 actual

Este instructivo no se ejecuta solo. Hay que aprobarlo antes de abrir puertos o reiniciar Express.

La aplicación quedará en `http://LA_IP_PUBLICA/`. Swagger quedará en `http://LA_IP_PUBLICA/api/docs`. Express sigue en el puerto 3000, pero solo acepta conexiones desde la propia instancia. PostgreSQL RDS no se abre a internet.

No hay dominio ni certificado. La demostración usa HTTP. Una persona en la misma red puede leer contraseñas y el JWT. En la presentación usa cuentas ficticias y no muestres el token completo.

## Qué queda igual

- La instancia EC2 actual.
- RDS, el usuario `vet_app`, el certificado CA y los datos existentes.
- El túnel SSH de Windows: el puerto local 3001 sigue llegando al puerto 3000 de Ubuntu.
- El puerto 3000 de Windows no se toca.

## 1. Preparar el build en Windows

En `Vet-San-Marcos-React`, rama `hana`:

```powershell
$env:VITE_API_BASE_URL='/api'
npm.cmd run build
```

Resultado esperado: la carpeta `dist` y, dentro de `dist/index.html`, rutas que empiezan por `/assets/`, no por `/Vet-San-Marcos-React/`.

## 2. Copiar el build a EC2

Desde PowerShell, con la clave y la IP que ya usas para el túnel:

```powershell
scp -i RUTA_DE_TU_CLAVE.pem -r dist ubuntu@LA_IP_PUBLICA:/tmp/vet-dist
scp -i RUTA_DE_TU_CLAVE.pem despliegue\nginx-vet.conf ubuntu@LA_IP_PUBLICA:/tmp/nginx-vet.conf
```

El archivo `nginx-vet.conf` está en el backend. Ajusta la ruta si lo copias desde esa carpeta.

## 3. En Ubuntu, publicar los archivos

```bash
sudo mkdir -p /var/www/vet-san-marcos
sudo rm -rf /var/www/vet-san-marcos/*
sudo cp -r /tmp/vet-dist/* /var/www/vet-san-marcos/
sudo chown -R www-data:www-data /var/www/vet-san-marcos
```

El archivo ya usa `server_name _`. No hay que escribir la IP. Luego:

```bash
sudo apt-get update
sudo apt-get install -y nginx
sudo cp /tmp/nginx-vet.conf /etc/nginx/sites-available/vet-san-marcos
sudo ln -sfn /etc/nginx/sites-available/vet-san-marcos /etc/nginx/sites-enabled/vet-san-marcos
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl reload nginx
```

`sudo nginx -t` debe decir `syntax is ok` y `test is successful`.

## 4. Dejar Express solo en la instancia

En el backend de la instancia, el `server.js` nuevo escucha en `127.0.0.1`. Hay que subir ese archivo y reiniciar el proceso que ya usan. No cambies el `.env`.

Con Nginx y Axios en `/api`, el navegador llama a la API en el mismo origen. CORS no necesita la IP pública. El archivo actual tampoco guarda una IP en `FRONTEND_URL`.

Reinicia Express con el mismo método que ya está en la instancia. El mensaje esperado es:

```text
BD conectada
API Express lista en 127.0.0.1:3000
```

## 5. Abrir solo el puerto 80

En el grupo de seguridad de la instancia, agrega entrada TCP 80 desde `0.0.0.0/0`. No abras 5432. No hace falta abrir 3000 cuando Nginx ya hace de proxy.

## 6. Comprobar

Desde otro computador, o con los datos móviles:

1. `http://LA_IP_PUBLICA/` abre el inicio.
2. Recargar en `/login` sigue mostrando el inicio de sesión.
3. `http://LA_IP_PUBLICA/api/openapi.json` responde 200.
4. `http://LA_IP_PUBLICA/api/docs` abre Swagger.
5. En Authorize pega un JWT recién obtenido, sin guardarlo en un documento.
6. `GET /api/auth/me` desde Swagger responde 200 con ese token y 401 sin token.

## Volver atrás

```bash
sudo rm /etc/nginx/sites-enabled/vet-san-marcos
sudo systemctl reload nginx
```

Para que Express vuelva a escuchar en todas las interfaces, define `HOST=0.0.0.0` en el entorno y reinicia el proceso. No borres RDS ni el `.env`.
