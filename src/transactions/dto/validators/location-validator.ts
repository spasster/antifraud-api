import {
  registerDecorator,
  ValidationOptions,
  ValidatorConstraint,
  ValidatorConstraintInterface,
  ValidationArguments,
} from 'class-validator';

@ValidatorConstraint({ name: 'locationCoordinates', async: false })
export class LocationCoordinatesConstraint
  implements ValidatorConstraintInterface
{
  validate(location: any, args: ValidationArguments): boolean {
    if (!location || typeof location !== 'object') {
      return true;
    }

    const hasLatitude = location.latitude !== undefined && location.latitude !== null;
    const hasLongitude = location.longitude !== undefined && location.longitude !== null;

    if (hasLatitude && hasLongitude) {
      return true;
    }

    if (!hasLatitude && !hasLongitude) {
      return true;
    }

    return false;
  }

  defaultMessage(args: ValidationArguments): string {
    return 'If location is provided, both latitude and longitude must be present together';
  }
}

export function LocationCoordinates(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      target: object.constructor,
      propertyName: propertyName,
      options: validationOptions,
      constraints: [],
      validator: LocationCoordinatesConstraint,
    });
  };
}
