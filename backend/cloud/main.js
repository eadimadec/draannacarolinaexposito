// Cloud Code do site da Dra. Anna Carolina Expósito.
// Cada arquivo de functions/ registra as suas cloud functions.
require('./functions/files');
require('./functions/jobs');
require('./functions/auth');
require('./functions/posts');
require('./functions/categories');
require('./functions/media');
require('./functions/team');
require('./functions/audit');
require('./functions/public');

// Fecha as classes assim que o servidor sobe (e tenta de novo se ainda não der).
(function lockOnBoot(attempt) {
  setTimeout(() => {
    require('./utilities/schema').ensureLocked().catch((error) => {
      console.error('ensureLocked:', error && error.message);
      if (attempt < 5) lockOnBoot(attempt + 1);
    });
  }, 3000 * (attempt + 1));
})(0);
