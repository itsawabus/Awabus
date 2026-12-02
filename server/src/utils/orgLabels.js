// Words each kind of organization uses on screens and in messages. Schools keep
// their existing terms. Other organizations call their passengers "Personnel"
// and their routes "Areas" (an area is a Route record, see models/Route.js).
const LABELS = {
  School: {
    route: 'Route',
    routes: 'Routes',
    passenger: 'Student',
    passengers: 'Students',
    contact: 'Parent',
    contacts: 'Parents',
  },
  Other: {
    route: 'Area',
    routes: 'Areas',
    passenger: 'Personnel',
    passengers: 'Personnel',
    contact: 'Personnel',
    contacts: 'Personnel',
  },
};

export const ORG_TYPES = ['School', 'Other'];

export function labelsFor(type) {
  return LABELS[type] || LABELS.School;
}
