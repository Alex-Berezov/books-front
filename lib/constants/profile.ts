// Границы ника — те же числа, что `@MinLength(3)` у `UpdateMeDto` (`books/src/modules/users/dto/update-me.dto.ts`)
// и `USER_NICKNAME_MAX_LENGTH` (`books/src/shared/constants/validation.ts`) (LEGACY-471, T222).
export const NICKNAME_MIN_LENGTH = 3;
export const NICKNAME_MAX_LENGTH = 30;
// Шаблон ника — тот же, что `@Matches` у `UpdateMeDto`.
export const NICKNAME_PATTERN = /^[a-zA-Z0-9_]+$/;
