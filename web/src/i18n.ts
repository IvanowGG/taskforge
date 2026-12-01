import type { Lang } from './settings';

const en = {
  boards: 'Boards', newBoard: 'New board', newCard: 'New card', newColumn: 'Add column', search: 'Search cards…',
  kanban: 'Board', list: 'List', calendar: 'Calendar', settings: 'Settings', signIn: 'Sign in', signOut: 'Sign out',
  username: 'Username', password: 'Password', setupTitle: 'Create the admin account', setupHint: 'First run: this account owns the workspace.',
  createAdmin: 'Create admin', welcomeBack: 'Welcome back', archive: 'Archive', archived: 'Archived', restore: 'Restore',
  delete: 'Delete', description: 'Description', checklist: 'Checklist', labels: 'Labels', priority: 'Priority', due: 'Due date',
  addItem: 'Add an item…', addLabel: 'Add label…', write: 'Write', preview: 'Preview', noDescription: 'No description yet.',
  appearance: 'Appearance', theme: 'Theme', accent: 'Accent', font: 'Font', density: 'Density', radius: 'Corner radius',
  motion: 'Animations', background: 'Background', glass: 'Glass panels', cardStyle: 'Card style', language: 'Language',
  customTheme: 'Custom theme', blur: 'Blur', dim: 'Dim', upload: 'Upload image', filters: 'Filters', all: 'All',
  undo: 'Undo', undone: 'Undone', conflict: 'Someone else changed this card first. Showing the latest version.',
  exportBoard: 'Export board as JSON', importBoard: 'Import board from JSON', commandHint: 'Type a command or search…',
  shortcuts: 'Keyboard shortcuts', overdue: 'Overdue', today: 'Today', noCards: 'Drop cards here', live: 'Live',
  showArchived: 'Show archived', untitled: 'Untitled', deleteBoard: 'Delete board', title: 'Title', none: 'None',
  assignees: 'Assignees', reminder: 'Reminder', comments: 'Comments', addComment: 'Write a comment…', send: 'Send',
  members: 'Members', addMember: 'Add member', reminderFired: 'Reminder',
};
export type Strings = typeof en;

const bg: Strings = {
  boards: 'Табла', newBoard: 'Ново табло', newCard: 'Нова карта', newColumn: 'Нова колона', search: 'Търси карти…',
  kanban: 'Табло', list: 'Списък', calendar: 'Календар', settings: 'Настройки', signIn: 'Вход', signOut: 'Изход',
  username: 'Потребител', password: 'Парола', setupTitle: 'Създай администратор', setupHint: 'Първо пускане: този акаунт притежава работното място.',
  createAdmin: 'Създай', welcomeBack: 'Добре дошли отново', archive: 'Архивирай', archived: 'Архив', restore: 'Възстанови',
  delete: 'Изтрий', description: 'Описание', checklist: 'Списък задачи', labels: 'Етикети', priority: 'Приоритет', due: 'Краен срок',
  addItem: 'Добави елемент…', addLabel: 'Добави етикет…', write: 'Писане', preview: 'Преглед', noDescription: 'Все още няма описание.',
  appearance: 'Външен вид', theme: 'Тема', accent: 'Акцент', font: 'Шрифт', density: 'Плътност', radius: 'Заобляне',
  motion: 'Анимации', background: 'Фон', glass: 'Стъклени панели', cardStyle: 'Стил на картите', language: 'Език',
  customTheme: 'Собствена тема', blur: 'Размазване', dim: 'Затъмняване', upload: 'Качи изображение', filters: 'Филтри', all: 'Всички',
  undo: 'Отмени', undone: 'Отменено', conflict: 'Някой друг промени картата преди вас. Показана е последната версия.',
  exportBoard: 'Експорт на таблото (JSON)', importBoard: 'Импорт на табло (JSON)', commandHint: 'Въведете команда или търсене…',
  shortcuts: 'Клавишни комбинации', overdue: 'Просрочени', today: 'Днес', noCards: 'Пуснете карти тук', live: 'На живо',
  showArchived: 'Покажи архива', untitled: 'Без име', deleteBoard: 'Изтрий таблото', title: 'Заглавие', none: 'Няма',
  assignees: 'Изпълнители', reminder: 'Напомняне', comments: 'Коментари', addComment: 'Напишете коментар…', send: 'Изпрати',
  members: 'Членове', addMember: 'Добави член', reminderFired: 'Напомняне',
};

export const STRINGS: Record<Lang, Strings> = { en, bg };
