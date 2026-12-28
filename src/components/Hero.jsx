import { Fragment } from 'react'
import { HERO, LINKS } from '../content.js'

/** The inner span slides in when the page opens. */
function Line({ text, className }) {
  return (
    <span className={`hero-line ${className}`}>
      <span>{text}</span>
    </span>
  )
}

/** The links keep the places, Bulbs.jsx hangs a light bulb with the logo into each one. Without WebGL the CSS draws it. */
function Links({ pose }) {
  return (
    <ul className="hero-links">
      {LINKS.map(({ name, icon, url }, i) => {
        const tell = (news) => () => Object.assign(pose.current.links[i], news)
        return (
          <li key={name} className="hero-link" style={{ '--icon': `url("${icon}")` }}>
            <a
              href={url || undefined}
              target={url.startsWith('http') ? '_blank' : undefined}
              rel="noreferrer"
              draggable={false}
              onPointerEnter={tell({ near: 1 })}
              onPointerLeave={tell({ near: 0, held: 0 })}
              onPointerDown={tell({ held: 1 })}
              onPointerUp={tell({ held: 0 })}
              onPointerCancel={tell({ near: 0, held: 0 })}
              onFocus={tell({ near: 1 })}
              onBlur={tell({ near: 0 })}
              onClick={tell({ on: 1 })}
            >
              <span className="hero-bulb" aria-hidden="true" />
              <span className="hero-link-name">{name}</span>
            </a>
          </li>
        )
      })}
    </ul>
  )
}

export default function Hero({ pose }) {
  return (
    <>
      <h1 className="hero-title">
        <Line text={HERO.greeting} className="hero-greeting" />
        {HERO.intro.map((text) => (
          <Fragment key={text}>
            {' '}
            <Line text={text} className="hero-intro" />
          </Fragment>
        ))}
      </h1>
      <Links pose={pose} />
    </>
  )
}
