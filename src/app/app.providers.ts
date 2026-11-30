import type { InjectionToken, Provider } from '@nestjs/common';

/**
 * Use-case'ы живут в domain и не знают о Nest (нет @Injectable), поэтому регистрируются
 * фабрикой. Один вариадический хелпер вместо provideUseCase/provideUseCase2 и ручных
 * фабрик в ProfileModule: токены перечисляются в порядке аргументов конструктора.
 */
export function provideUseCase<TUseCase, TArgs extends unknown[]>(
	UseCaseClass: new (...args: TArgs) => TUseCase,
	...deps: InjectionToken[]
): Provider<TUseCase> {
	return {
		provide: UseCaseClass,
		useFactory: (...args: unknown[]): TUseCase => new UseCaseClass(...(args as TArgs)),
		inject: deps,
	};
}
