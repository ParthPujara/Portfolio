// All site copy lives here
// Logos come from the simple-icons package: https://simpleicons.org lists the file names
import github from 'simple-icons/icons/github.svg'
import gmail from 'simple-icons/icons/gmail.svg'
import css from 'simple-icons/icons/css.svg'
import html from 'simple-icons/icons/html5.svg'
import javascript from 'simple-icons/icons/javascript.svg'
import mongodb from 'simple-icons/icons/mongodb.svg'
import mysql from 'simple-icons/icons/mysql.svg'
import postgresql from 'simple-icons/icons/postgresql.svg'
import react from 'simple-icons/icons/react.svg'
import three from 'simple-icons/icons/threedotjs.svg'
import linkedin from './icons/linkedin.svg'

export const SCENE_LABEL = 'Parth as a 3D character in a navy hoodie with a backpack, walking through the page as you scroll'

export const HERO = {
  greeting: 'Hello there!',
  intro: ['I am', 'Parth Pujara'],
}

// The light bulbs in the hero. Links without a url only show up in "npm run dev"
export const LINKS = [
  { name: 'LinkedIn', icon: linkedin, url: 'https://www.linkedin.com/in/parth-pujara/' },
  { name: 'GitHub', icon: github, url: 'https://www.github.com/ParthPujara' },
  { name: 'Gmail', icon: gmail, url: 'mailto:parthpujara08@gmail.com' },
].filter(({ url }) => url || import.meta.env.DEV)

export const ABOUT = {
  title: 'About me',
  // Draft text, replace with your own
  lead: 'I like websites that feel alive.',
  body: [
    'This one is a good example. That is me on the right, and I only walk when you scroll.',
    'Every section is a stop on the way, so keep going and I will show you around.',
  ],
}

export const EXPERIENCE = {
  title: 'Experience',
  lead: 'The road so far.',
  // One street lamp per job, oldest first. A second role at the same company gets a second light on the lamp.
  // Months are "year-month". Leave out "to" for the job you have now. The durations are worked out from the dates.
  jobs: [
    {
      company: 'Sumay Infotech',
      place: 'Ahmedabad, Gujarat, India',
      roles: [{ title: 'Frontend Web Developer', type: 'Full-time', from: '2022-08', to: '2022-09' }],
    },
    {
      company: 'Eightspheres Technologies',
      roles: [{ title: 'Frontend Web Developer', type: 'Freelance', from: '2023-05', to: '2023-10' }],
    },
    {
      company: 'Odoo',
      place: 'Gandhinagar, Gujarat, India · On-site',
      roles: [
        { title: 'Software Developer Intern', type: 'Internship', from: '2025-01', to: '2025-07' },
        { title: 'Odoo Developer', type: 'Full-time', from: '2025-08' },
      ],
    },
  ],
}

export const SKILLS = {
  title: 'Skills',
  lead: 'What I build with.',
  // To add a skill: import its logo above, then add a line here
  items: [
    { name: 'React', icon: react },
    { name: 'Three.js', icon: three },
    { name: 'HTML', icon: html },
    { name: 'CSS', icon: css },
    { name: 'JavaScript', icon: javascript },
    { name: 'MongoDB', icon: mongodb },
    { name: 'PostgreSQL', icon: postgresql },
    { name: 'MySQL', icon: mysql },
  ],
}

export const CONTACT = {
  title: 'Contact me',
  lead: 'Write me a letter.',
  send: 'Fold and send',
  // Where letters go: the address of a form service such as Formspree (https://formspree.io), or your own server.
  // It receives a POST request with the fields name, email and message.
  // While this is empty, "npm run dev" plays the animation without sending, and the live site shows the error below.
  endpoint: '',
  failed: 'Not sent. Your letter is still here, please try again.',
  sent: (name) => `Thank you, ${name}!`,
  sentNote: 'Your letter is on its way. See that new star? That one is yours.',
  again: 'Write another letter',
}
