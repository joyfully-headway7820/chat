import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface LoginResult {
  token: string;
  username: string;
  role: 'user' | 'admin';
}

export interface Room {
  id: string;
  name: string;
  description: string;
  access: 'public' | 'private';
  memberIds: string[];
}

@Injectable({ providedIn: 'root' })
export class AuthApi {
  private http = inject(HttpClient);
  private api = 'http://127.0.0.1:3000';

  register(username: string, password: string): Observable<{ username: string; role: string }> {
    return this.http.post<{ username: string; role: string }>(this.api + '/register', {
      username,
      password,
    });
  }

  login(username: string, password: string): Observable<LoginResult> {
    return this.http.post<LoginResult>(this.api + '/login', { username, password });
  }

  rooms(token: string): Observable<Room[]> {
    const headers = new HttpHeaders({ Authorization: `Bearer ${token}` });
    return this.http.get<Room[]>(this.api + '/rooms', { headers });
  }
}
