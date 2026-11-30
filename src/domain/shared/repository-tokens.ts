// Единственное место объявления DI-токенов репозиториев (раньше токены дублировались
// строками в каждом интерфейсе и здесь). Symbol исключает коллизии и опечатки.
export const ANALYTICS_REPOSITORY_TOKEN = Symbol('IAnalyticsRepository');
export const ARTICLE_REPOSITORY_TOKEN = Symbol('IArticleRepository');
export const CERTIFICATE_REPOSITORY_TOKEN = Symbol('ICertificateRepository');
export const COURSE_REPOSITORY_TOKEN = Symbol('ICourseRepository');
export const CURRICULUM_REPOSITORY_TOKEN = Symbol('ICurriculumRepository');
export const ENGAGEMENT_REPOSITORY_TOKEN = Symbol('IEngagementRepository');
export const NEWSLETTER_REPOSITORY_TOKEN = Symbol('INewsletterRepository');
export const OG_REPOSITORY_TOKEN = Symbol('IOgRepository');
export const PLAYBACK_REPOSITORY_TOKEN = Symbol('IPlaybackRepository');
export const PROFILE_REPOSITORY_TOKEN = Symbol('IProfileRepository');
export const REVIEW_REPOSITORY_TOKEN = Symbol('IReviewRepository');
export const SEO_REPOSITORY_TOKEN = Symbol('ISeoRepository');
export const SUPPORT_REPOSITORY_TOKEN = Symbol('ISupportRepository');
export const USER_REPOSITORY_TOKEN = Symbol('IUserRepository');
