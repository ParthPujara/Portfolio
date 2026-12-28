import { SKILLS } from '../content.js'

/**
 * The list keeps the places, Lanterns.jsx hangs a paper lantern with the logo into each one.
 * Without WebGL the CSS draws simple lanterns instead (.is-plain).
 */
export default function Skills({ pose }) {
  return (
    <section className="skills" aria-labelledby="skills-title">
      <div className="skills-intro">
        <h2 id="skills-title">{SKILLS.title}</h2>
        <p>{SKILLS.lead}</p>
      </div>
      <ul>
        {SKILLS.items.map(({ name, icon }, i) => (
          <li
            key={name}
            className="skill"
            style={{ '--icon': `url("${icon}")` }}
            onPointerEnter={() => {
              pose.current.pokes[i] = 1
            }}
          >
            <span className="skill-lantern" aria-hidden="true" />
            <span className="skill-name">{name}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
