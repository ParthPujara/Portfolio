import { Fragment } from 'react'
import { EXPERIENCE } from '../content.js'
import { duration, formatMonth } from './dates.js'

/** One line with dots between the parts. A line that is too long only breaks after a dot. */
function Line({ parts, ...props }) {
  const shown = parts.filter(Boolean)
  return (
    <p {...props}>
      {shown.map((part, i) => (
        <Fragment key={part}>
          <span>{i < shown.length - 1 ? `${part} ·` : part}</span>{' '}
        </Fragment>
      ))}
    </p>
  )
}

/**
 * A road with one street lamp per job, oldest first. StreetLamps.jsx draws the lamps, and every text moves with its lamp.
 * Each role has its own light: --lit is set when he pulls the cord.
 */
export default function Experience() {
  return (
    <section className="experience" aria-labelledby="experience-title">
      <div className="experience-intro">
        <h2 id="experience-title">{EXPERIENCE.title}</h2>
        <p>{EXPERIENCE.lead}</p>
      </div>
      <ol>
        {EXPERIENCE.jobs.map(({ company, place, roles }) => {
          const total = roles.length > 1 && duration(roles[0].from, roles.at(-1).to)
          return (
            <li key={company} className="job">
              <div className="job-sign">
                <h3>{company}</h3>
                {(total || place) && <Line className="job-place" parts={[total, place]} />}
                {roles.map(({ title, type, from, to }) => (
                  <div key={title} className="job-role">
                    <h4>{title}</h4>
                    <Line parts={[type, `${formatMonth(from)} – ${formatMonth(to)}`, duration(from, to)]} />
                  </div>
                ))}
              </div>
              <span className="job-year" aria-hidden="true">
                {roles[0].from.slice(0, 4)}
              </span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
