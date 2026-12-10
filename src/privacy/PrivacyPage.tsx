import { Fitted } from '../app/Fitted'
import { BackIcon } from '../app/icons'
import { RouteLink } from '../app/RouteLink'
import { BANK_NAMES } from '../domain/types'
// The registry, not the parser's index: that one brings pdf.js with it.
import { SUPPORTED_BANKS } from '../parser/registry'
import { CONTACT } from '../site'
import './privacy.css'

/** The banks whose statements are read on the device: `BAC, BCR y Promerica`. */
const KNOWN_BANKS = new Intl.ListFormat('es-CR', { type: 'conjunction' }).format(SUPPORTED_BANKS.map((bank) => BANK_NAMES[bank]))

/** One row per kind of data: does it leave the device, and is it kept anywhere. */
const DATA: readonly { data: string; leaves: string; kept: string; out?: boolean }[] = [
  { data: 'Estados de cuenta que se leen en tu dispositivo', leaves: 'No', kept: 'No' },
  { data: 'Archivos que se leen con IA: otros bancos, PDF escaneados y fotos', leaves: 'Sí, para leerlos', kept: 'No', out: true },
  {
    data: 'Listas de transacciones en Excel o CSV',
    leaves: 'Solo una muestra, con los montos cambiados',
    kept: 'No',
    out: true,
  },
  {
    data: 'Nombres de comercios, porcentajes y notas de SINPE',
    leaves: 'Sí, si la personalización está activada',
    kept: 'No',
    out: true,
  },
  {
    data: 'Tu dirección IP',
    leaves: 'Sí, como en cualquier sitio web',
    kept: 'Solo en registros técnicos, por un tiempo limitado',
    out: true,
  },
]

/** A screen change moves no focus by itself: land it on the page's heading. */
const focusOnArrival = (heading: HTMLElement | null) => heading?.focus({ preventScroll: true })

interface PrivacyPageProps {
  /** Reached from inside the app, not loaded at this URL: the heading takes the focus. */
  arrived: boolean
}

export function PrivacyPage({ arrived }: PrivacyPageProps) {
  return (
    <main className="page privacy-page">
      <div className="policy-top">
        <RouteLink to="home" className="policy-home" aria-label="Volver a BAC Wrapped">
          <Fitted as="p" className="policy-mark" lines={['BAC', 'WRAPPED']} />
        </RouteLink>
        <RouteLink to="home" className="button button-quiet policy-leave">
          <BackIcon />
          Volver al inicio
        </RouteLink>
      </div>

      <article className="policy">
        <header className="policy-header">
          <h1 ref={arrived ? focusOnArrival : undefined} tabIndex={-1}>
            Política de privacidad
          </h1>
          <p className="policy-date">Esta política está vigente desde el 10 de diciembre de 2026.</p>
        </header>

        <section aria-labelledby="policy-summary">
          <h2 id="policy-summary">Resumen</h2>
          <p>
            BAC Wrapped arma tu historia en tu dispositivo y no guarda tus estados de cuenta ni tus movimientos en ningún servidor. La
            página lee en tu dispositivo los estados de cuenta de {KNOWN_BANKS}, y los archivos que lee ahí no salen de él. Cuando un
            archivo es de otro banco, es un PDF escaneado o es una foto, la página lo lee con inteligencia artificial (IA), así que el
            archivo sí se envía, y tampoco se guarda. De una lista de transacciones en Excel o CSV se envía solo una muestra, para que
            la IA indique cómo está ordenada.
          </p>

          <div className="policy-table">
            <table>
              <caption>Qué datos salen de tu dispositivo y cuáles se guardan</caption>
              <thead>
                <tr>
                  <th scope="col">Dato</th>
                  <th scope="col">¿Sale de tu dispositivo?</th>
                  <th scope="col">¿Se guarda?</th>
                </tr>
              </thead>
              <tbody>
                {DATA.map((row) => (
                  <tr key={row.data} data-out={row.out || undefined}>
                    <th scope="row">{row.data}</th>
                    <td>{row.leaves}</td>
                    <td>{row.kept}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section aria-labelledby="policy-who">
          <h2 id="policy-who">Quién es responsable</h2>
          <p>
            Joseph Vargas, una persona física en Costa Rica, es el responsable de BAC Wrapped. BAC Wrapped es un proyecto personal y sin
            fines comerciales, y no está afiliado a BAC Credomatic ni a los demás bancos cuyos estados de cuenta lee. Los nombres y las
            marcas de los bancos pertenecen a sus dueños, y ningún banco recibe datos de BAC Wrapped. Podés contactarme en{' '}
            <a href={CONTACT.href}>{CONTACT.label}</a>.
          </p>
        </section>

        <section aria-labelledby="policy-device">
          <h2 id="policy-device">Qué se queda en tu dispositivo</h2>
          <p>
            Tu navegador lee los estados de cuenta de {KNOWN_BANKS} y hace todos los cálculos en tu dispositivo. Cuando un estado de
            cuenta se lee en tu dispositivo, no enviamos a ningún servidor el PDF, tu nombre, tus números de cuenta y de tarjeta, tus
            saldos ni la lista de tus movimientos.
          </p>
          <p>
            Tus datos existen solo mientras la página está abierta, y se borran cuando la cerrás o la recargás. El sitio no tiene cuentas
            de usuario y no usa cookies.
          </p>
        </section>

        <section aria-labelledby="policy-sent">
          <h2 id="policy-sent">Qué enviamos para personalizar tu historia</h2>
          <p>
            La personalización usa IA para reconocer los comercios donde compraste y para escribir algunos textos de tu historia, como
            los apodos de los meses. Para personalizar enviamos nombres de comercios y lugares, porcentajes y rangos aproximados de tu
            gasto, y las notas que escribiste en tus SINPE. No enviamos tu nombre, montos, saldos, números de cuenta ni números de
            tarjeta.
          </p>
          <p>
            Las notas de SINPE van tal como las escribiste, así que el nombre de una persona también va si lo pusiste en una nota.
          </p>
          <p>
            La personalización viene activada. Podés apagarla antes de armar tu Wrapped con el interruptor &quot;Personalizar con
            IA&quot;, que está en el aviso &quot;Qué pasa con tus datos&quot; de la página de inicio. Sin personalización, tu historia
            reconoce menos comercios y usa textos más generales.
          </p>
        </section>

        <section aria-labelledby="policy-ai-reading">
          <h2 id="policy-ai-reading">Qué enviamos cuando un archivo se lee con IA</h2>
          <p>
            BAC Wrapped lee con IA los archivos que tu dispositivo no puede leer solo. Son los estados de cuenta de otros bancos, los
            PDF escaneados, las fotos, las listas de transacciones en Excel o CSV y los estados de cuenta de un banco de la lista que
            vengan en un formato que la página todavía no conoce. La lectura empieza cuando agregás el archivo, y la página te muestra
            cuáles archivos se leen con IA.
          </p>
          <p>
            De un PDF con texto enviamos el texto del estado de cuenta, con los nombres y los montos de tus movimientos. Antes de
            enviarlo, tu dispositivo oculta los números de cuenta y de tarjeta, y deja solo sus últimos cuatro dígitos. También oculta
            los números de identificación, los correos y los teléfonos. De una foto o de un PDF escaneado enviamos la imagen completa.
          </p>
          <p>
            De una lista de transacciones en Excel o CSV enviamos solo una muestra, y tu dispositivo lee el resto. La muestra lleva los
            títulos de las columnas, unas pocas filas del inicio y del final, y algunos ejemplos de descripciones. Antes de enviarla, tu
            dispositivo deja solo los últimos cuatro dígitos de los números de cuenta, de tarjeta y de identificación, oculta los correos
            y los teléfonos, y cambia cada dígito de los montos por otro al azar. Los nombres que aparezcan en las descripciones sí van.
            La IA responde cómo está ordenada la lista, y tu dispositivo lee todas las filas con esa respuesta.
          </p>
          <p>
            La IA puede leer mal algún movimiento, y por eso la página marca los estados de cuenta que se leyeron con IA. Mientras tengás
            cargado un archivo leído con IA, la personalización queda activada. Si preferís no usar la IA para leer archivos, subí solo
            los PDF originales de los bancos de la lista.
          </p>
        </section>

        <section aria-labelledby="policy-handling">
          <h2 id="policy-handling">Qué pasa con los datos que enviamos</h2>
          <p>
            Los datos que enviamos pasan por nuestro servidor y llegan a un proveedor de modelos de IA, que puede estar fuera de Costa
            Rica. En cada solicitud le pedimos al proveedor que no conserve los datos, y nuestro servidor tampoco guarda lo que envía ni
            lo que recibe.
          </p>
          <p>
            Usamos tus datos solo para armar tu Wrapped. No vendemos datos ni mostramos publicidad, y tampoco armamos perfiles de vos
            para otras personas o empresas.
          </p>
          <p>
            Como en cualquier sitio web, el servidor recibe tu dirección IP, que es el número que identifica tu conexión. Cloudflare, el
            servicio que aloja el sitio, conserva registros técnicos por un tiempo limitado, y los registros no incluyen el contenido de
            tus archivos. La página también descarga el tipo de cambio del dólar del Banco Central para los años de tus estados de
            cuenta.
          </p>
        </section>

        <section aria-labelledby="policy-security">
          <h2 id="policy-security">Cómo protegemos tus datos</h2>
          <p>
            Los estados de cuenta que se leen en tu dispositivo se quedan ahí, así que no existe una copia en un servidor. El
            sitio funciona solo con una conexión cifrada (HTTPS), y los datos que enviamos viajan cifrados. BAC Wrapped nunca te pide tu
            usuario ni tu contraseña del banco.
          </p>
        </section>

        <section aria-labelledby="policy-sharing">
          <h2 id="policy-sharing">Qué pasa cuando compartís tu historia</h2>
          <p>
            Tu dispositivo genera las imágenes que compartís, y no nos envía nada cuando las compartís. Vos decidís qué compartís y con
            quién. Antes de compartir podés ocultar los montos, los nombres y las notas.
          </p>
        </section>

        <section aria-labelledby="policy-changes">
          <h2 id="policy-changes">Cambios en la política</h2>
          <p>Si cambiamos la política, publicamos la versión nueva en la misma página con su fecha.</p>
        </section>

        <p className="policy-back">
          <RouteLink to="home">Volver al inicio</RouteLink>
        </p>
      </article>
    </main>
  )
}
