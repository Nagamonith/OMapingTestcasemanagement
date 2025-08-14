import { Component, inject, signal, OnInit, OnDestroy } from '@angular/core';
import { FormBuilder, FormArray, Validators, ReactiveFormsModule, FormsModule, FormGroup } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute, Router } from '@angular/router';
import { TestCaseService } from 'src/app/shared/services/test-case.service';
import { ManualTestCaseStep, TestCaseDetailResponse, CreateTestCaseRequest, UpdateTestCaseRequest, TestCaseAttributeRequest } from 'src/app/shared/modles/test-case.model';
import { ModuleAttribute, ModuleAttributeRequest, ProductModule } from 'src/app/shared/modles/module.model';
import { VersionOption } from 'src/app/shared/modles/product.model';
import { AlertComponent } from "src/app/shared/alert/alert.component";
import { ChangeDetectorRef } from '@angular/core';
import { ModuleService } from 'src/app/shared/services/module.service';
import { catchError, forkJoin, map, Observable, of, switchMap, tap, throwError, Subject, takeUntil } from 'rxjs';
import { IdResponse } from 'src/app/shared/modles/product.model';

interface TestCaseFilter {
  testCaseId: string;
  useCase: string;
  version: string; // This is still the version string for filtering
}

@Component({
  selector: 'app-edit-testcases',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, FormsModule, RouterModule, AlertComponent],
  templateUrl: './edit-testcases.component.html',
  styleUrls: ['./edit-testcases.component.css']
})
export class EditTestcasesComponent implements OnInit, OnDestroy {
  private fb = inject(FormBuilder);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private testCaseService = inject(TestCaseService);
  private moduleService = inject(ModuleService);
  private cdr = inject(ChangeDetectorRef);
  private destroy$ = new Subject<void>();

  selectedModule = signal<string>('');
  productId = signal<string>('');
  modules = signal<ProductModule[]>([]);
  isEditing = signal(false);
  loading = signal(false);
  testCases = signal<TestCaseDetailResponse[]>([]);
  filteredTestCases = signal<TestCaseDetailResponse[]>([]);
  
  // Updated to use VersionOption instead of string array
  versionOptions = signal<VersionOption[]>([]);
  
  filter = signal<TestCaseFilter>({
    testCaseId: '',
    useCase: '',
    version: ''
  });

  // Alert handling
  showAlert = false;
  alertMessage = '';
  alertType: 'success' | 'error' | 'warning' = 'warning';
  isConfirmAlert = false;
  pendingDeleteId: string | null = null;

  // Module attributes
  moduleAttributes = signal<ModuleAttribute[]>([]);
  showModuleAttributesForm = signal(false);
  currentModuleAttribute = signal<ModuleAttribute | null>(null);

  // Form definition with proper typing
  form = this.fb.group({
    id: [''],
    moduleId: ['', Validators.required],
    productVersionId: [''], // This is the GUID that goes to backend
    selectedVersion: ['', Validators.required], // This is for UI selection (version string)
    testCaseId: ['', [Validators.required, Validators.pattern(/^TC\d+/)]],
    useCase: ['', [Validators.required, Validators.minLength(5)]],
    scenario: ['', [Validators.required, Validators.minLength(10)]],
    testType: ['Manual', Validators.required],
    testTool: [''],
    result: ['Pending'],
    actual: [''],
    remarks: [''],
    steps: this.fb.array<FormGroup>([]),
    attributes: this.fb.array<FormGroup>([])
  });

  ngOnInit(): void {
    // Subscribe to route parameters
    this.route.paramMap.pipe(
      takeUntil(this.destroy$)
    ).subscribe(params => {
      const moduleId = params.get('moduleId');
      if (moduleId && moduleId !== this.selectedModule()) {
        this.selectedModule.set(moduleId);
        this.form.patchValue({ moduleId });
        this.loadTestCases(moduleId);
        this.loadModuleAttributes(moduleId);
      }
    });

    this.route.queryParamMap.pipe(
      takeUntil(this.destroy$)
    ).subscribe(params => {
      const productId = params.get('productId');
      if (productId && productId !== this.productId()) {
        this.productId.set(productId);
        this.loadModules(productId);
        this.loadVersionOptions(); // Load version options when productId is available
      }
    });

    // Watch for selectedVersion changes and update productVersionId
    // In your ngOnInit, modify the version change subscription:
this.form.get('selectedVersion')?.valueChanges.pipe(
  takeUntil(this.destroy$)
).subscribe(selectedVersion => {
  const versionOption = this.versionOptions().find(v => v.version === selectedVersion);
  if (versionOption) {
    this.form.patchValue({
      productVersionId: versionOption.id
    }, { emitEvent: false }); // Prevent infinite loop
  } else {
    // Handle case where version isn't found (shouldn't happen with proper dropdown)
    console.warn('Selected version not found in options');
    this.form.patchValue({
      productVersionId: ''
    }, { emitEvent: false });
  }
});
}

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  // Form array getters with proper typing
  get steps(): FormArray<FormGroup> {
    return this.form.get('steps') as FormArray<FormGroup>;
  }

  get attributes(): FormArray<FormGroup> {
    return this.form.get('attributes') as FormArray<FormGroup>;
  }

  // Step management
  createStep(step?: ManualTestCaseStep): FormGroup {
    return this.fb.group({
      id: [step?.id || null],
      steps: [step?.steps || '', Validators.required],
      expectedResult: [step?.expectedResult || '', Validators.required]
    });
  }

  addStep(step?: ManualTestCaseStep): void {
    this.steps.push(this.createStep(step));
  }

  removeStep(index: number): void {
    if (this.steps.length > 1) {
      this.steps.removeAt(index);
    }
  }

  // Data loading methods
  loadModules(productId: string): void {
    if (!productId) {
      this.showAlertMessage('Product ID is required', 'error');
      return;
    }

    this.moduleService.getModulesByProduct(productId).pipe(
      takeUntil(this.destroy$),
      catchError(error => {
        console.error('Error loading modules:', error);
        this.showAlertMessage('Failed to load modules', 'error');
        return of([]);
      })
    ).subscribe(modules => {
      this.modules.set(modules);
    });
  }

  loadVersionOptions(): void {
    const productId = this.productId();
    if (!productId) {
      console.warn('Product ID is required for loading version options');
      return;
    }

    this.testCaseService.getVersionOptions(productId).pipe(
      takeUntil(this.destroy$),
      catchError(error => {
        console.error('Error loading version options:', error);
        this.showAlertMessage('Failed to load version options', 'error');
        return of([{ id: 'default', version: 'V1.0', isActive: true }]);
      })
    ).subscribe(options => {
      this.versionOptions.set(options);
      
      // Set default version if form doesn't have one selected
      if (!this.form.get('selectedVersion')?.value && options.length > 0) {
        const defaultVersion = options.find(v => v.isActive) || options[0];
        this.form.patchValue({ 
          selectedVersion: defaultVersion.version,
          productVersionId: defaultVersion.id 
        });
      }
    });
  }

  loadTestCases(moduleId: string): void {
    if (!moduleId) {
      this.showAlertMessage('Module ID is required', 'error');
      return;
    }

    this.loading.set(true);
    
    // Pass productId to get version enrichment
    this.testCaseService.getTestCaseDetailByModule(moduleId, this.productId()).pipe(
      takeUntil(this.destroy$),
      tap(testCases => {
        console.log('Loaded test cases:', testCases);
      }),
      catchError(error => {
        console.error('Error loading test cases:', error);
        this.showAlertMessage('Failed to load test cases', 'error');
        return of([]);
      })
    ).subscribe({
      next: (testCases) => {
        this.testCases.set(testCases);
        this.applyFilters();
        this.loading.set(false);
      },
      error: (err) => {
        console.error('Error in test cases subscription:', err);
        this.showAlertMessage('Failed to load test cases', 'error');
        this.loading.set(false);
      }
    });
  }

  loadModuleAttributes(moduleId: string): void {
    if (!moduleId) {
      console.warn('Module ID is required for loading attributes');
      return;
    }

    this.moduleService.getModuleAttributes(moduleId).pipe(
      takeUntil(this.destroy$),
      catchError(error => {
        console.error('Error loading module attributes:', error);
        this.showAlertMessage('Failed to load module attributes', 'error');
        return of([]);
      })
    ).subscribe(attributes => {
      this.moduleAttributes.set(attributes);
    });
  }

  // Form handling
  openForm(): void {
    this.resetForm();
    this.setupFormForNew();
    this.isEditing.set(true);
  }

  private resetForm(): void {
  // Get the default version (active version or first available)
  const defaultVersion = this.versionOptions().find(v => v.isActive) || this.versionOptions()[0];
  
  this.form.reset({
    moduleId: this.selectedModule(),
    selectedVersion: defaultVersion?.version || '',
    productVersionId: defaultVersion?.id || '',
    testType: 'Manual',
    result: 'Pending'
  });

  // Clear form arrays
  while (this.steps.length !== 0) {
    this.steps.removeAt(0);
  }
  while (this.attributes.length !== 0) {
    this.attributes.removeAt(0);
  }
}

  private setupFormForNew(): void {
    // Add one empty step by default
    this.addStep();

    // Add attribute fields based on module attributes
    this.moduleAttributes().forEach(attr => {
      this.attributes.push(this.fb.group({
        key: [attr.key, Validators.required],
        value: ['', attr.isRequired ? Validators.required : null]
      }));
    });
  }

startEditing(testCase: TestCaseDetailResponse): void {
    this.resetForm();
    
    // Validate we have version options loaded
    if (this.versionOptions().length === 0) {
      this.showAlertMessage('Version options not loaded yet. Please try again.', 'error');
      return;
    }

    // Find matching version - first by ID, then by version string, then fallback to active/default
    let matchingVersion = this.versionOptions().find(v => v.id === testCase.productVersionId);
    if (!matchingVersion && testCase.version) {
      matchingVersion = this.versionOptions().find(v => v.version === testCase.version);
    }
    
    // If still no match, use the active version or first available as fallback
    if (!matchingVersion) {
      matchingVersion = this.versionOptions().find(v => v.isActive) || this.versionOptions()[0];
      this.showAlertMessage(
        `Original version (${testCase.version || testCase.productVersionId}) not found. Using ${matchingVersion?.version} instead.`,
        'warning'
      );
    }

    // Set form values with proper null checks
    this.form.patchValue({
      id: testCase.id || '',
      moduleId: testCase.moduleId || this.selectedModule(),
      selectedVersion: matchingVersion?.version || '',
      productVersionId: matchingVersion?.id || '',
      testCaseId: testCase.testCaseId || '',
      useCase: testCase.useCase || '',
      scenario: testCase.scenario || '',
      testType: testCase.testType || 'Manual',
      testTool: testCase.testTool || '',
      result: testCase.result || 'Pending',
      actual: testCase.actual || '',
      remarks: testCase.remarks || ''
    });

    // Clear existing steps before adding new ones
    while (this.steps.length > 0) {
      this.steps.removeAt(0);
    }

    // Add steps with validation
    if (testCase.steps && testCase.steps.length > 0) {
      testCase.steps.forEach(step => {
        this.addStep({
          id: step.id,
          steps: step.steps || '',
          expectedResult: step.expectedResult || ''
        });
      });
    } else {
      // Add one empty step if none exist
      this.addStep();
    }

    // Clear existing attributes before adding new ones
    while (this.attributes.length > 0) {
      this.attributes.removeAt(0);
    }

    // Handle attributes with proper validation
    this.moduleAttributes().forEach(attr => {
      const existingValue = testCase.attributes?.find(a => a.key === attr.key)?.value || '';
      this.attributes.push(this.fb.group({
        key: [attr.key || '', Validators.required],
        value: [existingValue, attr.isRequired ? Validators.required : null]
      }));
    });

    // Mark as editing
    this.isEditing.set(true);
    
    // Trigger change detection if needed
    this.cdr.detectChanges();
  }

  cancelEditing(): void {
    this.resetForm();
    this.isEditing.set(false);
  }

  // FIXED SAVE OPERATIONS
  saveTestCase(): void {
    if (this.form.invalid) {
      this.markFormGroupTouched(this.form);
      this.showAlertMessage('Please fill all required fields correctly', 'error');
      return;
    }

    const formValue = this.form.getRawValue();
    
    // Validate required fields
    if (!this.validateFormValues(formValue)) {
      return;
    }

    const isUpdate = !!formValue.id;
    
    // Prepare steps data
    const stepsData: ManualTestCaseStep[] = this.steps.controls.map((stepGroup, index) => ({
      id: stepGroup.get('id')?.value || index + 1,
      steps: stepGroup.get('steps')?.value || '',
      expectedResult: stepGroup.get('expectedResult')?.value || ''
    }));

    // Prepare attributes data
    const attributesData: TestCaseAttributeRequest[] = this.attributes.controls
      .map(attrGroup => ({
        key: attrGroup.get('key')?.value || '',
        value: attrGroup.get('value')?.value || ''
      }))
      .filter(attr => attr.key); // Only include attributes with keys

    this.loading.set(true);

    if (isUpdate) {
      this.handleUpdateOperation(formValue, stepsData, attributesData);
    } else {
      this.handleCreateOperation(formValue, stepsData, attributesData);
    }
  }

private validateFormValues(formValue: any): boolean {
  // First check if we have a productVersionId
  if (!formValue.productVersionId) {
    // If not, check if we have a selectedVersion
    const selectedVersion = this.form.get('selectedVersion')?.value;
    
    if (!selectedVersion) {
      this.showAlertMessage('Please select a version', 'error');
      return false;
    }

    // Try to find matching version option
    const versionOption = this.versionOptions().find(v => v.version === selectedVersion);
    if (!versionOption) {
      this.showAlertMessage('Invalid version selected', 'error');
      return false;
    }

    // Update the productVersionId in the form
    this.form.patchValue({
      productVersionId: versionOption.id
    }, { emitEvent: false });

    // Update the formValue reference
    formValue.productVersionId = versionOption.id;
  }

  // Validate module ID
  if (!formValue.moduleId) {
    this.showAlertMessage('Module ID is required', 'error');
    return false;
  }

  // Validate test case ID for new test cases
  if (!formValue.id && !formValue.testCaseId) {
    this.showAlertMessage('Test Case ID is required for new test cases', 'error');
    return false;
  }

  // Validate test case ID format (TC followed by numbers)
  if (formValue.testCaseId && !/^TC\d+/.test(formValue.testCaseId)) {
    this.showAlertMessage('Test Case ID must start with TC followed by numbers', 'error');
    return false;
  }

  // Validate required fields
  if (!formValue.useCase) {
    this.showAlertMessage('Use Case is required', 'error');
    return false;
  }

  if (!formValue.scenario) {
    this.showAlertMessage('Scenario is required', 'error');
    return false;
  }

  // Validate minimum lengths
  if (formValue.useCase.length < 5) {
    this.showAlertMessage('Use Case must be at least 5 characters', 'error');
    return false;
  }

  if (formValue.scenario.length < 10) {
    this.showAlertMessage('Scenario must be at least 10 characters', 'error');
    return false;
  }

  // Validate steps if present
  if (this.steps.length > 0) {
    for (let i = 0; i < this.steps.length; i++) {
      const step = this.steps.at(i);
      if (!step.get('steps')?.value) {
        this.showAlertMessage(`Step ${i + 1}: Description is required`, 'error');
        return false;
      }
      if (!step.get('expectedResult')?.value) {
        this.showAlertMessage(`Step ${i + 1}: Expected result is required`, 'error');
        return false;
      }
    }
  }

  // Validate required attributes
  if (this.attributes.length > 0) {
    for (let i = 0; i < this.attributes.length; i++) {
      const attr = this.attributes.at(i);
      const attrDef = this.moduleAttributes().find(a => a.key === attr.get('key')?.value);
      
      if (attrDef?.isRequired && !attr.get('value')?.value) {
        this.showAlertMessage(`Attribute "${attrDef.name}" is required`, 'error');
        return false;
      }
    }
  }

  return true;
}

  private handleUpdateOperation(
    formValue: any,
    stepsData: ManualTestCaseStep[],
    attributesData: TestCaseAttributeRequest[]
  ): void {
    const updatePayload: UpdateTestCaseRequest = {
      productVersionId: formValue.productVersionId, // Send the GUID to backend
      useCase: formValue.useCase,
      scenario: formValue.scenario,
      testType: formValue.testType,
      testTool: formValue.testTool,
      result: formValue.result,
      actual: formValue.actual,
      remarks: formValue.remarks
    };

    this.testCaseService.updateTestCase(formValue.moduleId, formValue.id, updatePayload).pipe(
      switchMap(() => {
        const operations: Observable<any>[] = [];
        
        // Replace steps if any exist
        if (stepsData.length > 0) {
          operations.push(
            this.testCaseService.replaceTestCaseSteps(formValue.id, stepsData).pipe(
              catchError(error => {
                console.error('Error replacing steps:', error);
                return of(null);
              })
            )
          );
        }
        
        // Update attributes if they exist
        if (attributesData.length > 0) {
          operations.push(
            this.testCaseService.updateTestCaseAttributes(
              formValue.moduleId,
              formValue.id,
              attributesData
            ).pipe(
              catchError(error => {
                console.error('Error updating attributes:', error);
                return of(null);
              })
            )
          );
        }
        
        return operations.length > 0 ? forkJoin(operations) : of([]);
      }),
      takeUntil(this.destroy$)
    ).subscribe({
      next: () => {
        this.showAlertMessage('Test case updated successfully', 'success');
        this.loadTestCases(formValue.moduleId);
        this.cancelEditing();
        this.loading.set(false);
      },
      error: (error) => this.handleOperationError(error, 'update')
    });
  }

  private handleCreateOperation(
    formValue: any,
    stepsData: ManualTestCaseStep[],
    attributesData: TestCaseAttributeRequest[]
  ): void {
    const createPayload: CreateTestCaseRequest = {
      moduleId: formValue.moduleId,
      productVersionId: formValue.productVersionId, // Send the GUID to backend
      testCaseId: formValue.testCaseId,
      useCase: formValue.useCase,
      scenario: formValue.scenario,
      testType: formValue.testType,
      testTool: formValue.testTool
    };

    this.testCaseService.createTestCase(formValue.moduleId, createPayload).pipe(
      switchMap((response: IdResponse) => {
        if (!response.id) {
          throw new Error('Test case created but no ID returned');
        }

        const operations: Observable<any>[] = [];
        
        // Add steps if they exist
        if (stepsData.length > 0) {
          operations.push(
            this.testCaseService.replaceTestCaseSteps(response.id, stepsData).pipe(
              catchError(error => {
                console.error('Error adding steps:', error);
                return of(null);
              })
            )
          );
        }

        // Add attributes if they exist
        if (attributesData.length > 0) {
          operations.push(
            this.testCaseService.updateTestCaseAttributes(
              formValue.moduleId,
              response.id,
              attributesData
            ).pipe(
              catchError(error => {
                console.error('Error adding attributes:', error);
                return of(null);
              })
            )
          );
        }

        return operations.length > 0 ? forkJoin(operations) : of(response);
      }),
      takeUntil(this.destroy$)
    ).subscribe({
      next: () => {
        this.showAlertMessage('Test case created successfully', 'success');
        this.loadTestCases(formValue.moduleId);
        this.cancelEditing();
        this.loading.set(false);
      },
      error: (error) => this.handleOperationError(error, 'create')
    });
  }

  private handleOperationError(error: any, operation: 'create' | 'update'): void {
    console.error(`Error ${operation}ing test case:`, error);

    let errorMessage = `Failed to ${operation} test case`;
    if (error?.error?.message) {
      errorMessage += `: ${error.error.message}`;
    } else if (error?.message) {
      errorMessage += `: ${error.message}`;
    }

    this.showAlertMessage(errorMessage, 'error');
    this.loading.set(false);
  }

  // Module attribute management
  openModuleAttributes(): void {
    this.showModuleAttributesForm.set(true);
  }

  addModuleAttribute(): void {
    this.currentModuleAttribute.set({
      id: '',
      moduleId: this.selectedModule(),
      name: '',
      key: '',
      type: 'text',
      isRequired: false,
      options: undefined
    });
  }

  editModuleAttribute(attribute: ModuleAttribute): void {
    this.currentModuleAttribute.set({ ...attribute });
  }

  saveModuleAttribute(): void {
    const attribute = this.currentModuleAttribute();
    if (!attribute || !attribute.name || !attribute.key) {
      this.showAlertMessage('Name and Key are required', 'error');
      return;
    }

    const request: ModuleAttributeRequest = {
      name: attribute.name,
      key: attribute.key,
      type: attribute.type,
      isRequired: attribute.isRequired,
      options: attribute.options
    };

    const operation = attribute.id
      ? this.moduleService.updateModuleAttribute(this.selectedModule(), attribute.id, request)
      : this.moduleService.createModuleAttribute(this.selectedModule(), request);

    operation.pipe(
      takeUntil(this.destroy$)
    ).subscribe({
      next: () => {
        this.showAlertMessage(`Attribute ${attribute.id ? 'updated' : 'added'} successfully`, 'success');
        this.loadModuleAttributes(this.selectedModule());
        this.currentModuleAttribute.set(null);
      },
      error: (error) => {
        console.error('Error saving attribute:', error);
        this.showAlertMessage(`Failed to ${attribute.id ? 'update' : 'add'} attribute`, 'error');
      }
    });
  }

  deleteModuleAttribute(attributeId: string): void {
    if (!attributeId) {
      this.showAlertMessage('Cannot delete attribute without ID', 'error');
      return;
    }

    this.moduleService.deleteModuleAttribute(this.selectedModule(), attributeId).pipe(
      takeUntil(this.destroy$)
    ).subscribe({
      next: () => {
        this.showAlertMessage('Attribute deleted successfully', 'success');
        this.loadModuleAttributes(this.selectedModule());
      },
      error: (error) => {
        console.error('Error deleting attribute:', error);
        this.showAlertMessage('Failed to delete attribute', 'error');
      }
    });
  }

  closeModuleAttributeForm(): void {
    this.currentModuleAttribute.set(null);
    this.showModuleAttributesForm.set(false);
  }

  // Test case deletion
  deleteTestCase(id: string, event?: Event): void {
    event?.stopPropagation();
    
    this.pendingDeleteId = id;
    this.alertMessage = 'Are you sure you want to delete this test case?';
    this.alertType = 'warning';
    this.isConfirmAlert = true;
    this.showAlert = true;
  }

  handleConfirmDelete(): void {
    if (!this.pendingDeleteId) return;
    
    this.loading.set(true);
    this.testCaseService.deleteTestCase(this.selectedModule(), this.pendingDeleteId).pipe(
      takeUntil(this.destroy$)
    ).subscribe({
      next: () => {
        this.showAlertMessage('Test case deleted successfully', 'success');
        this.loadTestCases(this.selectedModule());
        this.loading.set(false);
      },
      error: (error) => {
        console.error('Error deleting test case:', error);
        this.showAlertMessage('Failed to delete test case', 'error');
        this.loading.set(false);
      },
      complete: () => {
        this.pendingDeleteId = null;
        this.showAlert = false;
      }
    });
  }

  handleCancelDelete(): void {
    this.pendingDeleteId = null;
    this.showAlert = false;
  }

  // Utility methods
  getModuleName(moduleId: string): string {
    const module = this.modules().find(m => m.id === moduleId);
    return module?.name || 'Unknown Module';
  }

  getAttributeValue(testCase: TestCaseDetailResponse, key: string): string {
    const attribute = testCase.attributes?.find(a => a.key === key);
    return attribute?.value || '-';
  }

  getUniqueAttributeNames(): string[] {
    return [...new Set(this.moduleAttributes().map(attr => attr.key))];
  }

  // Filtering - Updated to work with version strings
  applyFilters(): void {
    const { testCaseId, useCase, version } = this.filter();
    this.filteredTestCases.set(
      this.testCases().filter(tc => {
        const matchesId = !testCaseId || tc.testCaseId?.toLowerCase().includes(testCaseId.toLowerCase());
        const matchesUseCase = !useCase || tc.useCase?.toLowerCase().includes(useCase.toLowerCase());
        const matchesVersion = !version || tc.version === version || tc.productVersionName === version;
        
        return matchesId && matchesUseCase && matchesVersion;
      })
    );
  }

  updateFilter<K extends keyof TestCaseFilter>(key: K, value: string): void {
    this.filter.update(current => ({ ...current, [key]: value }));
    this.applyFilters();
  }

  // Get unique version strings for filter dropdown
  getUniqueVersions(): string[] {
    const versions = new Set<string>();
    this.testCases().forEach(tc => {
      if (tc.version) versions.add(tc.version);
      if (tc.productVersionName) versions.add(tc.productVersionName);
    });
    return Array.from(versions).sort().reverse();
  }

  // Navigation
  goBack(): void {
    this.router.navigate(['/tester/add-testcases'], {
      queryParams: this.productId() ? { productId: this.productId() } : undefined
    });
  }

  // Helper methods
  private showAlertMessage(message: string, type: 'success' | 'error' | 'warning'): void {
    this.alertMessage = message;
    this.alertType = type;
    this.isConfirmAlert = false;
    this.showAlert = true;
    
    if (type !== 'warning') {
      setTimeout(() => {
        this.showAlert = false;
      }, 3000);
    }
  }

  private markFormGroupTouched(formGroup: FormGroup): void {
    Object.keys(formGroup.controls).forEach(key => {
      const control = formGroup.get(key);
      if (control) {
        control.markAsTouched();
        
        if (control instanceof FormGroup) {
          this.markFormGroupTouched(control);
        } else if (control instanceof FormArray) {
          control.controls.forEach(c => {
            if (c instanceof FormGroup) {
              this.markFormGroupTouched(c);
            } else {
              c.markAsTouched();
            }
          });
        }
      }
    });
  }

  // Getters for template
  get isFormValid(): boolean {
    return this.form.valid;
  }

  get hasTestCases(): boolean {
    return this.testCases().length > 0;
  }

  get hasFilteredResults(): boolean {
    return this.filteredTestCases().length > 0;
  }

  get isLoadingData(): boolean {
    return this.loading();
  }
}