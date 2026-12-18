const RESOURCE_MAP = {
  python: {
    title: 'Python',
    url: 'https://docs.python.org/3/tutorial/',
    description: 'Learn Python syntax, functions, classes, modules, and hands-on exercises.',
  },
  sql: {
    title: 'SQL',
    url: 'https://sqlbolt.com/',
    description: 'Practice queries, joins, filtering, aggregation, and relational database concepts.',
  },
  'machine learning': {
    title: 'Machine Learning',
    url: 'https://www.kaggle.com/learn/intro-to-machine-learning',
    description: 'Study model fundamentals, training, validation, and hands-on Kaggle practice.',
  },
  react: {
    title: 'React',
    url: 'https://react.dev/learn',
    description: 'Learn components, props, state, hooks, and building interactive interfaces.',
  },
  javascript: {
    title: 'JavaScript',
    url: 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Scripting',
    description: 'Build syntax, DOM, events, asynchronous code, and browser programming skills.',
  },
  fastapi: {
    title: 'FastAPI',
    url: 'https://fastapi.tiangolo.com/tutorial/',
    description: 'Learn routes, validation, dependencies, authentication, and API testing.',
  },
  git: {
    title: 'Git',
    url: 'https://github.com/skills',
    description: 'Practice commits, branches, merges, pull requests, and version control workflows.',
  },
  docker: {
    title: 'Docker',
    url: 'https://docs.docker.com/get-started/',
    description: 'Learn images, containers, Dockerfiles, volumes, and local deployments.',
  },
  aws: {
    title: 'AWS',
    url: 'https://skillbuilder.aws/',
    description: 'Explore cloud concepts, core services, architecture, security, and labs.',
  },
  html: {
    title: 'HTML',
    url: 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Structuring_content',
    description: 'Learn semantic markup, forms, accessibility, images, and document structure.',
  },
  css: {
    title: 'CSS',
    url: 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Styling_basics',
    description: 'Practice layout, responsive design, flexbox, grid, animations, and selectors.',
  },
  java: {
    title: 'Java',
    url: 'https://dev.java/learn/',
    description: 'Study classes, objects, collections, exceptions, APIs, and Java application practice.',
  },
  'node.js': {
    title: 'Node.js',
    url: 'https://nodejs.org/en/learn/getting-started/introduction-to-nodejs',
    description: 'Learn server-side JavaScript, modules, APIs, packages, and asynchronous code.',
  },
  typescript: {
    title: 'TypeScript',
    url: 'https://www.typescriptlang.org/docs/handbook/intro.html',
    description: 'Practice types, interfaces, generics, narrowing, and safer application development.',
  },
  kubernetes: {
    title: 'Kubernetes',
    url: 'https://kubernetes.io/docs/tutorials/',
    description: 'Learn clusters, pods, deployments, services, configuration, and troubleshooting.',
  },
  postgresql: {
    title: 'PostgreSQL',
    url: 'https://www.postgresql.org/docs/current/tutorial.html',
    description: 'Practice SQL, schemas, indexes, transactions, joins, and database administration.',
  },
  mongodb: {
    title: 'MongoDB',
    url: 'https://learn.mongodb.com/',
    description: 'Learn documents, queries, aggregation, indexing, and application data modeling.',
  },
  'rest apis': {
    title: 'REST APIs',
    url: 'https://restfulapi.net/',
    description: 'Study HTTP methods, resources, status codes, authentication, and API design.',
  },
  'scikit-learn': {
    title: 'scikit-learn',
    url: 'https://scikit-learn.org/stable/tutorial/',
    description: 'Practice preprocessing, model training, evaluation, pipelines, and ML workflows.',
  },
  tensorflow: {
    title: 'TensorFlow',
    url: 'https://www.tensorflow.org/tutorials',
    description: 'Learn tensors, neural networks, training, evaluation, and hands-on model examples.',
  },
};

const STUDY_MAP = {
  python: {
    topics: [
      'Beginner: variables, data types, conditions, loops, functions, and modules.',
      'Intermediate: file handling, classes, decorators, virtual environments, and package management.',
      'Job-ready: testing, debugging, REST APIs, data structures, and a small complete application.',
    ],
    practice: 'Build a command-line task tracker that validates input, stores tasks in a JSON file, and adds unit tests.',
  },
  sql: {
    topics: [
      'Beginner: SELECT, WHERE, ORDER BY, GROUP BY, and basic joins.',
      'Intermediate: subqueries, CTEs, window functions, indexes, and transactions.',
      'Job-ready: database design, query optimization, stored procedures, and reporting queries.',
    ],
    practice: 'Create a small sales database and answer 10 reporting questions using joins, CTEs, and window functions.',
  },
  react: {
    topics: [
      'Beginner: JSX, components, props, events, and local state.',
      'Intermediate: hooks, context, forms, routing, and API data fetching.',
      'Job-ready: reusable architecture, testing, accessibility, performance, and deployment.',
    ],
    practice: 'Build a searchable task dashboard with reusable components, filters, loading states, and tests.',
  },
  javascript: {
    topics: [
      'Beginner: syntax, variables, functions, arrays, objects, and DOM events.',
      'Intermediate: closures, modules, promises, async/await, and browser APIs.',
      'Job-ready: testing, accessibility, error handling, bundling, and maintainable application architecture.',
    ],
    practice: 'Build a responsive weather or task app that fetches API data and handles loading and errors.',
  },
  fastapi: {
    topics: [
      'Beginner: Python types, routes, path/query parameters, and JSON responses.',
      'Intermediate: Pydantic models, dependencies, database integration, and authentication.',
      'Job-ready: testing, middleware, migrations, background tasks, Docker, and API documentation.',
    ],
    practice: 'Create a secure FastAPI CRUD service for tasks or inventory with validation and automated tests.',
  },
  git: {
    topics: [
      'Beginner: repositories, commits, status, branches, and basic merging.',
      'Intermediate: remotes, rebasing, conflict resolution, tags, and pull requests.',
      'Job-ready: branching strategies, code review workflows, CI, and team collaboration.',
    ],
    practice: 'Create a repository, complete two feature branches, resolve a merge conflict, and open a pull request.',
  },
};

const normalizeSkill = (skill) => String(skill || '')
  .trim()
  .toLowerCase()
  .replace(/\s+/g, ' ');

const displaySkill = (skill) => {
  const normalized = normalizeSkill(skill);
  if (!normalized) return 'This Skill';
  return RESOURCE_MAP[normalized]?.title
    || normalized.replace(/\b\w/g, (letter) => letter.toUpperCase());
};

export const getStudyResource = (skill, backendResources = []) => {
  const normalized = normalizeSkill(skill);
  const mapped = RESOURCE_MAP[normalized];
  const study = STUDY_MAP[normalized];
  const displayName = displaySkill(skill);
  const backendResource = Array.isArray(backendResources)
    ? backendResources.find((resource) => {
      if (typeof resource === 'string') return /^https?:\/\//i.test(resource);
      return /^https?:\/\//i.test(resource?.url || resource?.link || '');
    })
    : null;

  let url = mapped?.url || 'https://roadmap.sh/';
  let description = mapped?.description
    || `Build your ${displaySkill(skill)} skills through concepts, hands-on examples, and guided practice.`;

  if (typeof backendResource === 'object' && backendResource) {
    url = backendResource.url || backendResource.link || url;
    description = backendResource.description || backendResource.subtitle || description;
  } else if (typeof backendResource === 'string') {
    url = backendResource;
  }

  if (!/^https?:\/\//i.test(url)) url = 'https://roadmap.sh/';

  const backendStudyResource = Array.isArray(backendResources)
    ? backendResources.find((resource) => resource && typeof resource === 'object'
      && Array.isArray(resource.study_topics))
    : null;

  const querySkill = encodeURIComponent(displayName).replace(/%20/g, '+');
  const videoUrl = backendStudyResource?.video_url
    || `https://www.youtube.com/results?search_query=${querySkill}+full+course+tutorial+in+english+tamil`;
  const readingUrl = backendStudyResource?.reading_url
    || mapped?.url
    || url;
  const topics = backendStudyResource?.study_topics?.length
    ? backendStudyResource.study_topics
    : study?.topics || [
      `Beginner: core ${displayName} terms, setup, syntax, and basic concepts.`,
      `Intermediate: common ${displayName} patterns, practical examples, debugging, and integrations.`,
      `Job-ready: real-world ${displayName} architecture, testing, performance, and project deployment.`,
    ];
  const practice = backendStudyResource?.practice_task
    || study?.practice
    || `Build a small ${displayName} project that demonstrates the core concepts, includes testing, and solves one real-world problem.`;

  return {
    title: `Study ${displayName} Step-by-Step`,
    url,
    description,
    videoUrl,
    readingUrl,
    topics,
    practice,
  };
};
