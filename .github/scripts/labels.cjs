// Etiquetas de issues y PR a partir de las casillas de su cuerpo. Lo usan los
// workflows con actions/github-script; las etiquetas están en .github/labels.json.
const config = require('../labels.json');

/** Líneas de la sección cuyo encabezado contiene `heading`, hasta el siguiente encabezado o `---`. */
function sectionLines(body, heading) {
  const lines = (body ?? '').split(/\r?\n/);
  const start = lines.findIndex((line) => /^#{1,6}\s/.test(line) && line.includes(heading));
  if (start === -1) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^(---|#{1,6}\s)/.test(line));
  return end === -1 ? rest : rest.slice(0, end);
}

/** Etiquetas que hay que poner y quitar. Solo toca las secciones presentes en el cuerpo. */
function labelChanges(body, currentLabels) {
  const current = new Set(currentLabels);
  const toAdd = [];
  const toRemove = [];
  for (const section of config.sections) {
    const lines = sectionLines(body, section.heading);
    if (lines === null) continue;
    for (const option of section.options) {
      const checked = lines.some((line) => /^\s*[-*]\s*\[[xX]\]/.test(line) && line.includes('`' + option.key + '`'));
      if (checked && !current.has(option.label)) toAdd.push(option.label);
      if (!checked && current.has(option.label)) toRemove.push(option.label);
    }
  }
  return { toAdd, toRemove };
}

function definitionOf(label) {
  const options = config.sections.flatMap((section) => section.options);
  return [...options, ...Object.values(config.testStatus)].find((definition) => definition.label === label);
}

/** Crea la etiqueta con su color si aún no existe en el repositorio. */
async function ensureLabel(github, repository, label) {
  const definition = definitionOf(label);
  try {
    await github.rest.issues.createLabel({
      ...repository,
      name: label,
      color: definition?.color ?? 'ededed',
      description: definition?.description ?? '',
    });
  } catch (error) {
    if (error.status !== 422) throw error; // 422 = ya existe
  }
}

async function removeLabel(github, repository, issueNumber, label) {
  try {
    await github.rest.issues.removeLabel({ ...repository, issue_number: issueNumber, name: label });
  } catch (error) {
    if (error.status !== 404) throw error;
  }
}

async function syncLabelsFromBody({ github, context, core }) {
  const item = context.payload.pull_request ?? context.payload.issue;
  const repository = context.repo;
  const { toAdd, toRemove } = labelChanges(
    item.body,
    item.labels.map((label) => label.name),
  );
  for (const label of toAdd) await ensureLabel(github, repository, label);
  if (toAdd.length > 0) {
    await github.rest.issues.addLabels({ ...repository, issue_number: item.number, labels: toAdd });
  }
  for (const label of toRemove) await removeLabel(github, repository, item.number, label);
  core.info(`Añadidas: ${toAdd.join(', ') || 'ninguna'}. Quitadas: ${toRemove.join(', ') || 'ninguna'}.`);
}

/** Pone `test passed` o `test failed` y deja un único comentario con el enlace a la ejecución. */
async function markTestStatus({ github, context }, passed) {
  const repository = context.repo;
  const issueNumber = context.payload.pull_request.number;
  const { passed: passedLabel, failed: failedLabel } = config.testStatus;
  const [label, opposite] = passed ? [passedLabel.label, failedLabel.label] : [failedLabel.label, passedLabel.label];

  await ensureLabel(github, repository, label);
  await removeLabel(github, repository, issueNumber, opposite);
  await github.rest.issues.addLabels({ ...repository, issue_number: issueNumber, labels: [label] });

  const marker = '<!-- tests-status -->';
  const runUrl = `${context.serverUrl}/${repository.owner}/${repository.repo}/actions/runs/${context.runId}`;
  const body = `${marker}\n${passed ? '✅ Los tests pasan' : '❌ Los tests fallan'} en CI.\n\n[Ver la ejecución](${runUrl})`;
  const comments = await github.paginate(github.rest.issues.listComments, {
    ...repository,
    issue_number: issueNumber,
    per_page: 100,
  });
  const previous = comments.find((comment) => comment.body?.includes(marker));
  if (previous) await github.rest.issues.updateComment({ ...repository, comment_id: previous.id, body });
  else await github.rest.issues.createComment({ ...repository, issue_number: issueNumber, body });
}

module.exports = { labelChanges, syncLabelsFromBody, markTestStatus };
