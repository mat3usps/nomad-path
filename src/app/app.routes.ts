import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./components/nomad-path/nomad-path.component').then(
        (m) => m.NomadPathComponent
      ),
  },
  {
    path: 'pick-location',
    loadComponent: () =>
      import('./components/map-location-picker/map-location-picker.component').then(
        (m) => m.MapLocationPickerComponent
      ),
  },
  {
    path: 'path',
    redirectTo: '',
    pathMatch: 'full',
  },
];
