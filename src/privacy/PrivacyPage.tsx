import { Fitted } from '../app/Fitted'
import { RouteLink } from '../app/RouteLink'
import { BANK_NAMES } from '../domain/types'
// The registry, not the parser's index: that one brings pdf.js with it.
import { SUPPORTED_BANKS } from '../parser/registry'
import { CONTACT } from '../site'
import './privacy.css'

const ONLY_PERSONALISED = 'Sí, solo con la personalización activada'

/** The banks whose statements are read on the device: `BAC, BCR y Promerica`. */
const KNOWN_BANKS = new Intl.ListFormat('es-CR', { type: 'conjunction' }).format(SUPPORTED_BANKS.map((bank) => BANK_NAMES[bank]))

/** One row per kind of data: does it leave the device, and is it kept anywhere. */
const DATA: readonly { data: string; leaves: string; kept: string; out?: boolean }[] = [
  {
    data: 'Los estados de cuenta en PDF de los bancos que BAC Wrapped conoce, con tu nombre, tus números de cuenta, de tarjeta e IBAN y las referencias de tus movimientos',
    leaves: 'No',
    kept: 'No',
  },
  { data: 'Los montos, los saldos, el salario y cada movimiento con su fecha de esos estados de cuenta', leaves: 'No', kept: 'No' },
  {
    data: 'Los archivos de otros bancos, los PDF escaneados y las fotos, con su texto sin números de cuenta ni de tarjeta o con su imagen completa',
    leaves: 'Sí, cuando los agregás',
    kept: 'No',
    out: true,
  },
  { data: 'Nombres de comercios y su lugar', leaves: ONLY_PERSONALISED, kept: 'No', out: true },
  { data: 'Porcentajes y rangos aproximados de tu gasto', leaves: ONLY_PERSONALISED, kept: 'No', out: true },
  { data: 'Notas de SINPE', leaves: ONLY_PERSONALISED, kept: 'No', out: true },
  {
    data: 'Datos técnicos de la conexión: tu dirección IP y los años o las fechas del tipo de cambio que pide la página',
    leaves: 'Sí',
    kept: 'Cloudflare los conserva en registros técnicos por un tiempo limitado',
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
      <RouteLink to="home" className="policy-home" aria-label="Volver a BAC Wrapped">
        <Fitted as="p" className="policy-mark" lines={['BAC', 'WRAPPED']} />
      </RouteLink>

      <article className="policy">
        <header className="policy-header">
          <h1 ref={arrived ? focusOnArrival : undefined} tabIndex={-1}>
            Política de privacidad
          </h1>
          <p className="policy-date">Esta política está vigente desde el 8 de diciembre de 2026.</p>
        </header>

        <section aria-labelledby="policy-summary">
          <h2 id="policy-summary">Resumen</h2>
          <p>
            BAC Wrapped lee en tu dispositivo los estados de cuenta de {KNOWN_BANKS}, y no los sube a ningún servidor ni los guarda. Si
            dejás activada la personalización con inteligencia artificial (IA), enviamos a un modelo de IA solo nombres de comercios y
            su lugar, porcentajes, rangos aproximados y tus notas de SINPE. Para personalizar no enviamos montos, saldos, números de
            cuenta ni números de tarjeta. Podés apagar la personalización con el botón &quot;No personalizar&quot; antes de armar tu
            Wrapped.
          </p>
          <p>
            Los archivos de otros bancos, los PDF escaneados y las fotos se leen con IA. Cuando agregás uno, BAC Wrapped envía su
            contenido a un modelo de IA para leerlo, con los nombres y los montos de tus movimientos, y no lo guarda. La página indica
            junto a la lista de bancos cuáles archivos se leen así.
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
          <h2 id="policy-who">Quién es responsable de tus datos</h2>
          <p>
            Joseph Vargas, una persona física en Costa Rica, es el responsable de BAC Wrapped. BAC Wrapped es un proyecto personal y sin
            fines comerciales, y no está afiliado a BAC Credomatic ni a los demás bancos cuyos estados de cuenta lee. Los nombres y las
            marcas de los bancos pertenecen a sus dueños. Ningún banco recibe datos de BAC Wrapped. Para hacer una
            consulta sobre tus datos o sobre la política de privacidad, escribile a Joseph en su perfil de GitHub,{' '}
            <a href={CONTACT.href}>{CONTACT.label}</a>.
          </p>
        </section>

        <section aria-labelledby="policy-device">
          <h2 id="policy-device">Qué datos se quedan en tu dispositivo</h2>
          <p>
            La mayor parte de tus datos nunca sale de tu dispositivo, porque tu navegador lee los estados de cuenta y hace los cálculos ahí
            mismo. No enviamos ni guardamos los datos de la siguiente lista cuando el estado de cuenta es de un banco que BAC Wrapped
            conoce.
          </p>
          <ul>
            <li>
              Documentos e identificadores
              <ul>
                <li>los archivos PDF</li>
                <li>tu nombre</li>
                <li>los números de cuenta, de tarjeta e IBAN</li>
                <li>las referencias de tus movimientos</li>
              </ul>
            </li>
            <li>
              Dinero y movimientos
              <ul>
                <li>los saldos</li>
                <li>cada movimiento con su fecha y su monto</li>
                <li>los montos de tu salario</li>
              </ul>
            </li>
          </ul>
          <p>
            De esos estados de cuenta tampoco enviamos los nombres de las personas que te enviaron plata o que la recibieron de vos,
            salvo los nombres que estén escritos en una nota de SINPE.
          </p>
          <p>
            Tus datos existen solo en la memoria de la pestaña del navegador, y se borran cuando cerrás o recargás la página. El sitio no
            tiene cuentas de usuario y no usa cookies, que son archivos pequeños que un sitio deja en tu navegador. Tampoco guarda datos en
            tu navegador de otra forma ni usa herramientas que midan tus visitas.
          </p>
        </section>

        <section aria-labelledby="policy-sent">
          <h2 id="policy-sent">Qué datos enviamos para personalizar tu historia</h2>
          <p>
            Si la personalización está activada, enviamos algunos datos a nuestro servidor, y el servidor los pasa a un proveedor de modelos
            de IA. Usamos la IA para reconocer comercios y para escribir las etiquetas de tu historia, que son los apodos de los meses, las
            observaciones, un pronóstico y un personaje.
          </p>
          <p>
            En cada solicitud le pedimos al proveedor de IA que no conserve ni recopile los datos. Dependemos de que el proveedor cumpla lo
            que pedimos, porque no podemos comprobarlo por nuestra cuenta. El proveedor puede tratar los datos fuera de Costa Rica.
          </p>
          <p>
            Para reconocer comercios, enviamos tres datos de cada comercio que BAC Wrapped no conoce: el nombre del comercio como aparece en
            el estado de cuenta, el lugar impreso junto al nombre y la moneda. Si un comercio está registrado con el nombre de una persona,
            el nombre de la persona va como nombre del comercio.
          </p>
          <p>Para escribir las etiquetas, enviamos un resumen de tu año que contiene los datos de la siguiente lista.</p>
          <ul>
            <li>
              Nombres
              <ul>
                <li>nombres de comercios y sus categorías</li>
                <li>ciudades y países de tus viajes</li>
                <li>nombres de tus suscripciones</li>
                <li>el comercio y el mes de tu compra más grande, y los lugares de tu salida más cara</li>
              </ul>
            </li>
            <li>
              Porcentajes y rangos
              <ul>
                <li>el porcentaje de tu gasto o de tus compras que corresponde a cada comercio, categoría, mes y día de la semana</li>
                <li>rangos aproximados en lugar de cantidades exactas, por ejemplo &quot;entre 51 y 100 compras&quot;</li>
                <li>cuántas veces más gastás en los días cercanos al pago de tu salario</li>
                <li>cuántas veces más costó tu salida más cara que una salida normal</li>
              </ul>
            </li>
            <li>
              Notas de SINPE
              <ul>
                <li>el texto de las notas que escribiste en tus transferencias de SINPE Móvil</li>
              </ul>
            </li>
            <li>
              Salario
              <ul>
                <li>un rango aproximado de cuántos pagos recibiste</li>
                <li>el mes y el porcentaje de un aumento</li>
                <li>el porcentaje que te retienen del salario</li>
              </ul>
            </li>
          </ul>
          <p>
            Con la personalización activada tampoco enviamos montos de dinero, cantidades exactas de movimientos, saldos ni montos de
            salario. Tampoco enviamos la lista de tus movimientos ni sus fechas exactas.
          </p>
          <p>
            Las notas de SINPE son texto libre, así que enviamos lo que vos hayás escrito en ellas. Si escribiste el nombre de una persona
            en una nota, el nombre va en los datos que enviamos.
          </p>
          <p>
            Las solicitudes de personalización no llevan tu nombre, ningún número de cuenta o de tarjeta, ni un identificador tuyo. Como
            toda solicitud en internet, llegan al servidor desde tu dirección IP, que es el número que identifica tu conexión.
          </p>
        </section>

        <section aria-labelledby="policy-ai-reading">
          <h2 id="policy-ai-reading">Qué datos enviamos cuando un archivo se lee con IA</h2>
          <p>
            BAC Wrapped lee con IA los archivos que no puede leer en tu dispositivo. Son los estados de cuenta de bancos o de productos
            que todavía no conoce, los PDF escaneados y las fotos. La lectura empieza cuando agregás uno de esos archivos, y la página
            indica junto a la lista de bancos cuáles se leen así.
          </p>
          <p>
            Si el archivo es un PDF con texto, enviamos el texto del estado de cuenta. Antes de enviarlo, tu dispositivo oculta los
            números de cuenta, de tarjeta e IBAN y deja solo sus últimos cuatro dígitos. También oculta los números de identificación,
            los correos y los teléfonos. El texto que enviamos sí lleva los nombres, los montos, los comercios, las fechas y las notas de
            tus movimientos.
          </p>
          <p>Si el archivo es una foto o un PDF escaneado, enviamos la imagen completa.</p>
          <p>
            Nuestro servidor pasa ese contenido a un proveedor de modelos de IA y le pide que no conserve ni recopile los datos, igual
            que con la personalización. El servidor no guarda el contenido ni la respuesta de la IA.
          </p>
          <p>
            La IA puede leer mal algunos movimientos. Tu dispositivo compara la lectura con los totales que imprime el estado de
            cuenta, y la página te avisa cuando no coinciden.
          </p>
          <p>
            Mientras tengás cargado un estado de cuenta leído con IA, la personalización queda activada. Si quitás esos archivos, podés
            apagarla de nuevo.
          </p>
          <p>
            Si preferís que un archivo no se lea con IA, no lo agregués. Si lo quitás mientras se lee, la página cancela la lectura, y
            el servidor no guarda lo que ya recibió.
          </p>
        </section>

        <section aria-labelledby="policy-technical">
          <h2 id="policy-technical">Qué datos técnicos recibe el servidor siempre</h2>
          <p>
            El servidor recibe tu dirección IP y los años de tus estados de cuenta aunque apagués la personalización. Recibe la dirección IP
            porque tu navegador la envía al cargar cualquier sitio. Recibe los años porque BAC Wrapped descarga el tipo de cambio del Banco
            Central, que es el precio del dólar en colones de cada día, para los años de tus estados de cuenta. Con la personalización
            activada, BAC Wrapped puede pedir además el tipo de cambio de los días más recientes, y entonces indica las fechas que
            necesita.
          </p>
        </section>

        <section aria-labelledby="policy-why">
          <h2 id="policy-why">Para qué usamos tus datos</h2>
          <p>
            Usamos tus datos solo para armar el Wrapped que pedís cuando cargás tus estados de cuenta. La base para tratar tus datos en tu
            dispositivo es que vos pedís el Wrapped. La base para enviar datos a la IA es tu elección de dejar la personalización
            activada. La base para leer un archivo con IA es que vos lo agregás, y la página indica de antemano cuáles archivos se leen
            así.
          </p>
          <p>
            La personalización viene activada, y el aviso aparece junto al botón para armar tu Wrapped. Podés apagarla ahí mismo con el
            botón &quot;No personalizar&quot; antes de empezar. Mientras tengás cargado un estado de cuenta leído con IA, queda
            activada. Sin personalización, BAC Wrapped reconoce menos comercios y usa etiquetas genéricas. No guardamos los datos que
            enviamos antes de que la apagués.
          </p>
          <p>
            No vendemos datos ni mostramos publicidad. Tampoco armamos perfiles de vos para otras personas o empresas. El personaje de tu
            historia es una etiqueta de humor que la IA escribe para vos, y no lo guardamos.
          </p>
        </section>

        <section aria-labelledby="policy-retention">
          <h2 id="policy-retention">Cuánto tiempo se guardan los datos</h2>
          <p>
            No guardamos ningún dato tuyo en el servidor. Tus estados de cuenta y los cálculos existen solo mientras la pestaña está
            abierta. El servidor usa los datos que enviamos para personalizar, o para leer un archivo con IA, solo para responder la
            solicitud, y los descarta cuando devuelve la respuesta. El servidor guarda únicamente el tipo de cambio público del Banco
            Central, que no es un dato tuyo.
          </p>
          <p>
            Cloudflare, como todo servicio de alojamiento, procesa las direcciones IP y conserva registros técnicos por un tiempo limitado.
            Los registros anotan la ruta pedida, el resultado, la duración y los códigos de error de cada solicitud. Cuando la página pide
            el tipo de cambio, la ruta incluye los años o las fechas pedidas. Los registros no incluyen el contenido que enviamos ni la
            respuesta de la IA. Nuestro servidor usa además la dirección IP por un momento, para limitar cuántas solicitudes seguidas
            acepta.
          </p>
        </section>

        <section aria-labelledby="policy-security">
          <h2 id="policy-security">Cómo protegemos tus datos</h2>
          <p>
            La principal protección es que los estados de cuenta de los bancos que BAC Wrapped conoce se quedan en tu dispositivo, y
            nadie puede sacar de un servidor datos que el servidor nunca recibió. El sitio funciona solo con una conexión cifrada
            (HTTPS), así que los datos que enviamos viajan
            cifrados. No hay cuentas de usuario, así que no guardamos contraseñas. BAC Wrapped nunca te pide tu usuario ni tu contraseña del
            banco.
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
          <RouteLink to="home">Volver a BAC Wrapped</RouteLink>
        </p>
      </article>
    </main>
  )
}
