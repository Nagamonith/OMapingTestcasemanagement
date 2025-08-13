import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { environment } from 'src/environments/environment';
import { 
  TestCase, 
  TestCaseResponse, 
  TestCaseDetailResponse, 
  CreateTestCaseRequest, 
  UpdateTestCaseRequest,
  ManualTestCaseStep,
  TestCaseAttribute,
  TestCaseAttributeRequest,
  TestCaseAttributeResponse
} from '../modles/test-case.model';
import { map, Observable, forkJoin, of, throwError } from 'rxjs';
import { catchError, switchMap, tap } from 'rxjs/operators';
import { IdResponse, ProductVersionResponse } from '../modles/product.model';
import { CreateModuleRequest, ProductModule, UpdateModuleRequest } from '../modles/module.model';
import { ModuleService } from './module.service';

@Injectable({
  providedIn: 'root'
})
export class TestCaseService {
  private apiUrl = `${environment.apiUrl}/api`;

  constructor(
    private http: HttpClient,
    private moduleService: ModuleService
  ) { }

  getTestCasesByModule(moduleId: string): Observable<TestCaseResponse[]> {
    if (!moduleId) {
      return throwError(() => new Error('Module ID is required'));
    }
    return this.http.get<TestCaseResponse[]>(
      `${this.apiUrl}/modules/${moduleId}/testcases`
    ).pipe(
      catchError(error => {
        console.error('Error fetching test cases:', error);
        return of([]); // Return empty array on error instead of throwing
      })
    );
  }

  getTestCaseById(moduleId: string, id: string): Observable<TestCaseDetailResponse> {
    if (!moduleId || !id) {
      return throwError(() => new Error('Module ID and Test Case ID are required'));
    }
    
    return this.http.get<TestCaseDetailResponse>(`${this.apiUrl}/modules/${moduleId}/testcases/${id}`).pipe(
      map((response: any) => {
        // Handle the case where steps might be in different formats
        let combinedSteps: ManualTestCaseStep[] = [];
        
        if (response.steps && Array.isArray(response.steps)) {
          // If steps is already an array of ManualTestCaseStep objects
          if (response.steps.length > 0 && typeof response.steps[0] === 'object' && 'steps' in response.steps[0]) {
            combinedSteps = response.steps;
          } else {
            // If steps is an array of strings, combine with expected
            const stepTexts: string[] = response.steps;
            const expectedTexts: string[] = Array.isArray(response.expected) ? response.expected : [];
            combinedSteps = stepTexts.map((text, idx) => ({
              id: idx + 1,
              steps: text || '',
              expectedResult: expectedTexts[idx] || ''
            }));
          }
        }
        
        return { 
          ...response, 
          steps: combinedSteps,
          attributes: response.attributes || []
        } as TestCaseDetailResponse;
      }),
      catchError(error => {
        console.error('Error fetching test case detail:', error);
        return throwError(() => error);
      })
    );
  }

  updateTestCase(moduleId: string, id: string, testCase: UpdateTestCaseRequest): Observable<void> {
    if (!moduleId || !id) {
      return throwError(() => new Error('Module ID and Test Case ID are required'));
    }
    
    return this.http.put<void>(`${this.apiUrl}/modules/${moduleId}/testcases/${id}`, testCase, {
      headers: new HttpHeaders({
        'Content-Type': 'application/json'
      })
    });
  }

  createTestCase(moduleId: string, testCase: CreateTestCaseRequest): Observable<IdResponse> {
    if (!moduleId) {
      return throwError(() => new Error('Module ID is required'));
    }
    
    // Ensure required fields are present
    const payload = {
      ...testCase,
      moduleId: moduleId,
      testType: testCase.testType || 'Manual'
    };
    
    return this.http.post<IdResponse>(`${this.apiUrl}/modules/${moduleId}/testcases`, payload, {
      headers: new HttpHeaders({
        'Content-Type': 'application/json'
      })
    });
  }

  updateTestCaseAttributes(moduleId: string, testCaseId: string, attributes: TestCaseAttributeRequest[]): Observable<void> {
    if (!moduleId || !testCaseId) {
      return throwError(() => new Error('Module ID and Test Case ID are required'));
    }
    
    return this.http.put<void>(
      `${this.apiUrl}/modules/${moduleId}/testcases/${testCaseId}/attributes`, 
      attributes,
      {
        headers: new HttpHeaders({
          'Content-Type': 'application/json'
        })
      }
    );
  }

  deleteTestCase(moduleId: string, id: string): Observable<void> {
    if (!moduleId || !id) {
      return throwError(() => new Error('Module ID and Test Case ID are required'));
    }
    
    return this.http.delete<void>(`${this.apiUrl}/modules/${moduleId}/testcases/${id}`);
  }

  getTestCaseSteps(testCaseId: string): Observable<ManualTestCaseStep[]> {
    if (!testCaseId) {
      return throwError(() => new Error('Test Case ID is required'));
    }
    
    return this.http.get<ManualTestCaseStep[]>(`${this.apiUrl}/testcases/${testCaseId}/steps`).pipe(
      catchError(error => {
        console.error('Error fetching steps:', error);
        return of([]); // Return empty array on error
      })
    );
  }

  addTestCaseStep(testCaseId: string, step: ManualTestCaseStep): Observable<void> {
    if (!testCaseId) {
      return throwError(() => new Error('Test Case ID is required'));
    }
    
    const payload = {
      id: step.id || 0,
      steps: step.steps || '',
      expectedResult: step.expectedResult || ''
    };
    
    return this.http.post<void>(
      `${this.apiUrl}/testcases/${testCaseId}/steps`,
      payload,
      {
        headers: new HttpHeaders({
          'Content-Type': 'application/json',
          'Accept': '*/*'
        })
      }
    ).pipe(
      catchError(error => {
        console.error('Error adding step:', {
          url: `${this.apiUrl}/testcases/${testCaseId}/steps`,
          error,
          status: error.status,
          errorResponse: error.error
        });
        return throwError(() => new Error('Failed to add step'));
      })
    );
  }

  updateTestCaseStep(testCaseId: string, stepId: number, step: ManualTestCaseStep): Observable<void> {
    if (!testCaseId || stepId === undefined) {
      return throwError(() => new Error('Test Case ID and Step ID are required'));
    }
    
    const payload = {
      steps: step.steps || '',
      expectedResult: step.expectedResult || ''
    };
    
    return this.http.put<void>(`${this.apiUrl}/testcases/${testCaseId}/steps/${stepId}`, payload, {
      headers: new HttpHeaders({
        'Content-Type': 'application/json'
      })
    });
  }

  deleteTestCaseStep(testCaseId: string, stepId: number): Observable<void> {
    if (!testCaseId || stepId === undefined) {
      return throwError(() => new Error('Test Case ID and Step ID are required'));
    }
    
    return this.http.delete<void>(`${this.apiUrl}/testcases/${testCaseId}/steps/${stepId}`);
  }

  // Fixed: Replace all steps at once
  replaceTestCaseSteps(testCaseId: string, steps: ManualTestCaseStep[]): Observable<void> {
    if (!testCaseId) {
      console.error('Missing testCaseId for steps replacement');
      return throwError(() => new Error('Test Case ID is required'));
    }

    console.log('Replacing steps for test case:', testCaseId, steps);

    // First, get existing steps and delete them
    return this.getTestCaseSteps(testCaseId).pipe(
      switchMap(existingSteps => {
        const deleteOperations = existingSteps.map((step, index) => 
          this.deleteTestCaseStep(testCaseId, step.id || index + 1).pipe(
            catchError(() => of(null)) // Continue even if delete fails
          )
        );
        
        // Delete all existing steps first
        return deleteOperations.length > 0 ? forkJoin(deleteOperations) : of([]);
      }),
      switchMap(() => {
        // Then add new steps
        const addOperations = steps.map(step => 
          this.addTestCaseStep(testCaseId, {
            steps: step.steps || '',
            expectedResult: step.expectedResult || ''
          })
        );
        
        return addOperations.length > 0 ? forkJoin(addOperations) : of([]);
      }),
      map(() => void 0), // Convert to void return type
      tap(() => console.log('Steps replaced successfully')),
      catchError(error => {
        console.error('Detailed steps replacement error:', {
          url: `${this.apiUrl}/testcases/${testCaseId}/steps`,
          error: error,
          status: error.status,
          statusText: error.statusText,
          errorResponse: error.error
        });
        return throwError(() => new Error(
          error.error?.message || 
          error.message || 
          'Failed to replace steps'
        ));
      })
    );
  }

  getTestCaseDetail(moduleId: string, testCaseId: string): Observable<TestCaseDetailResponse> {
    if (!moduleId || !testCaseId) {
      return throwError(() => new Error('Module ID and Test Case ID are required'));
    }
    
    return forkJoin([
      this.http.get<TestCaseDetailResponse>(`${this.apiUrl}/modules/${moduleId}/testcases/${testCaseId}`),
      this.http.get<ManualTestCaseStep[]>(`${this.apiUrl}/testcases/${testCaseId}/steps`).pipe(
        catchError(() => of([])) // Return empty array if steps fetch fails
      )
    ]).pipe(
      map(([testCase, steps]) => {
        return {
          ...testCase,
          steps: steps || [],
          attributes: testCase.attributes || []
        } as TestCaseDetailResponse;
      }),
      catchError(error => {
        console.error('Error fetching test case detail:', error);
        return throwError(() => error);
      })
    );
  }

  getTestCaseAttributes(moduleId: string, testCaseId: string): Observable<TestCaseAttributeResponse[]> {
    if (!moduleId || !testCaseId) {
      return throwError(() => new Error('Module ID and Test Case ID are required'));
    }
    
    return this.http.get<TestCaseAttributeResponse[]>(
      `${this.apiUrl}/modules/${moduleId}/testcases/${testCaseId}/attributes`
    ).pipe(
      catchError(error => {
        console.error('Error fetching attributes:', error);
        return of([]); // Return empty array on error
      })
    );
  }

  addTestCaseAttribute(moduleId: string, testCaseId: string, attribute: TestCaseAttributeRequest): Observable<void> {
    if (!moduleId || !testCaseId) {
      return throwError(() => new Error('Module ID and Test Case ID are required'));
    }
    
    return this.http.post<void>(`${this.apiUrl}/modules/${moduleId}/testcases/${testCaseId}/attributes`, attribute, {
      headers: new HttpHeaders({
        'Content-Type': 'application/json'
      })
    });
  }

  deleteTestCaseAttribute(moduleId: string, testCaseId: string, key: string): Observable<void> {
    if (!moduleId || !testCaseId || !key) {
      return throwError(() => new Error('Module ID, Test Case ID, and key are required'));
    }
    
    return this.http.delete<void>(`${this.apiUrl}/modules/${moduleId}/testcases/${testCaseId}/attributes/${key}`);
  }

  getTestCaseDetailByModule(moduleId: string): Observable<TestCaseDetailResponse[]> {
    if (!moduleId) {
      return throwError(() => new Error('Module ID is required'));
    }
    
    return this.getTestCasesByModule(moduleId).pipe(
      map(list => list || []),
      switchMap(list => {
        if (list.length === 0) {
          return of([] as TestCaseDetailResponse[]);
        }
        
        const detailRequests = list.map(tc => 
          this.getTestCaseDetail(moduleId, tc.id).pipe(
            catchError(error => {
              console.error(`Error fetching detail for test case ${tc.id}:`, error);
              return of(null);
            })
          )
        );
        
        return forkJoin(detailRequests).pipe(
          map(details => details.filter(detail => detail !== null) as TestCaseDetailResponse[])
        );
      }),
      catchError(error => {
        console.error('Error in getTestCaseDetailByModule:', error);
        return of([]);
      })
    );
  }

  createTestCaseAndSteps(moduleId: string, request: CreateTestCaseRequest): Observable<IdResponse> {
    if (!moduleId) {
      return throwError(() => new Error('Module ID is required'));
    }
    
    const { steps, ...createOnly } = request as any;
    return this.createTestCase(moduleId, createOnly).pipe(
      switchMap((idRes: IdResponse) => {
        if (steps && Array.isArray(steps) && steps.length > 0 && idRes?.id) {
          const addSteps$ = steps.map((s: ManualTestCaseStep) =>
            this.addTestCaseStep(idRes.id!, { steps: s.steps, expectedResult: s.expectedResult } as ManualTestCaseStep).pipe(
              catchError(error => {
                console.error('Error adding step:', error);
                return of(null); // Continue with other steps even if one fails
              })
            )
          );
          return forkJoin(addSteps$).pipe(map(() => idRes));
        }
        return of(idRes);
      })
    );
  }

  getModulesByProduct(productId: string): Observable<ProductModule[]> {
    if (!productId) {
      return throwError(() => new Error('Product ID is required'));
    }
    return this.moduleService.getModulesByProduct(productId);
  }

  getTestCasesByProduct(productId: string): Observable<TestCaseResponse[]> {
    if (!productId) {
      return throwError(() => new Error('Product ID is required'));
    }
    
    return this.moduleService.getModulesByProduct(productId).pipe(
      switchMap((modules: ProductModule[]) => {
        if (!modules || modules.length === 0) {
          return of([] as TestCaseResponse[]);
        }
        const requests = modules.map(m => 
          this.getTestCasesByModule(m.id).pipe(
            catchError(() => of([]))
          )
        );
        return forkJoin(requests).pipe(map(arr => arr.flat()));
      }),
      catchError(error => {
        console.error('Error getting test cases by product:', error);
        return of([]);
      })
    );
  }

  createModule(productId: string, module: CreateModuleRequest): Observable<IdResponse> {
    if (!productId) {
      return throwError(() => new Error('Product ID is required'));
    }
    
    return this.http.post<IdResponse>(
      `${this.apiUrl}/products/${productId}/modules`, 
      module,
      {
        headers: new HttpHeaders({
          'Content-Type': 'application/json'
        })
      }
    );
  }

  getProductVersions(productId: string): Observable<ProductVersionResponse[]> {
    if (!productId) {
      return throwError(() => new Error('Product ID is required'));
    }
    
    return this.http.get<ProductVersionResponse[]>(`${this.apiUrl}/products/${productId}/versions`).pipe(
      catchError(error => {
        console.error('Error fetching product versions:', error);
        return of([]);
      })
    );
  }

  getVersionsByModule(moduleId: string): Observable<string[]> {
    if (!moduleId) {
      return throwError(() => new Error('Module ID is required'));
    }
    
    return this.getTestCasesByModule(moduleId).pipe(
      map((testCases: TestCaseResponse[]) => {
        const versions = new Set<string>(['v1.0']); // Always include default version
        testCases.forEach(tc => {
          if (tc.version) {
            versions.add(tc.version);
          }
        });
        return Array.from(versions).sort().reverse();
      }),
      catchError(error => {
        console.error('Error getting versions by module:', error);
        return of(['v1.0']); // Return default version on error
      })
    );
  }

  updateModule(productId: string, moduleId: string, request: UpdateModuleRequest): Observable<ProductModule> {
    if (!productId || !moduleId) {
      return throwError(() => new Error('Product ID and Module ID are required'));
    }
    
    return this.http.put<ProductModule>(
      `${this.apiUrl}/products/${productId}/modules/${moduleId}`, 
      request,
      {
        headers: new HttpHeaders({
          'Content-Type': 'application/json'
        })
      }
    );
  }

  deleteModule(productId: string, moduleId: string): Observable<void> {
    if (!productId || !moduleId) {
      return throwError(() => new Error('Product ID and Module ID are required'));
    }
    
    return this.http.delete<void>(
      `${this.apiUrl}/products/${productId}/modules/${moduleId}`
    );
  }

  syncModuleAttributesToTestCases(moduleId: string): Observable<void> {
    if (!moduleId) {
      return throwError(() => new Error('Module ID is required'));
    }
    
    return this.moduleService.getModuleAttributes(moduleId).pipe(
      switchMap(moduleAttributes => {
        return this.getTestCaseDetailByModule(moduleId).pipe(
          switchMap(testCases => {
            if (testCases.length === 0) {
              return of(void 0);
            }
            
            const updateRequests = testCases.map(testCase => {
              const currentAttributes = testCase.attributes || [];
              
              const newAttributes = moduleAttributes.map(moduleAttr => {
                const existingAttr = currentAttributes.find(a => a.key === moduleAttr.key);
                
                return {
                  key: moduleAttr.key,
                  value: existingAttr?.value || ''
                };
              });

              const nonModuleAttributes = currentAttributes.filter(
                attr => !moduleAttributes.some(mAttr => mAttr.key === attr.key)
              );
              
              const mergedAttributes = [...newAttributes, ...nonModuleAttributes];

              return this.updateTestCaseAttributes(
                moduleId, 
                testCase.id, 
                mergedAttributes.map(a => ({ 
                  key: a.key, 
                  value: a.value 
                }))
              ).pipe(
                catchError(error => {
                  console.error(`Error updating attributes for test case ${testCase.id}:`, error);
                  return of(null); // Continue with other test cases
                })
              );
            });
            
            return forkJoin(updateRequests).pipe(map(() => void 0));
          })
        );
      }),
      catchError(error => {
        console.error('Error syncing module attributes:', error);
        return throwError(() => new Error('Failed to sync module attributes'));
      })
    );
  }
}

export type { ProductModule };