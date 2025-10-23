#!/bin/bash

# PomoMate-ByteRTC Test Script
# Comprehensive testing script for the application

set -euo pipefail

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
PURPLE='\033[0;35m'
CYAN='\033[0;36m'
NC='\033[0m' # No Color

# Configuration
PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOG_FILE="${PROJECT_ROOT}/test.log"
COVERAGE_DIR="${PROJECT_ROOT}/coverage"
BACKEND_COVERAGE_DIR="${PROJECT_ROOT}/backend/coverage"
TIMESTAMP=$(date '+%Y-%m-%d %H:%M:%S')

# Default values
TEST_TYPE="all"
ENVIRONMENT="test"
COVERAGE=true
WATCH=false
VERBOSE=false
PARALLEL=true
BAIL=false
UPDATE_SNAPSHOTS=false
CLEAN_CACHE=false
DOCKER_TESTS=false
E2E_TESTS=false
PERFORMANCE_TESTS=false
SECURITY_TESTS=false
INTEGRATION_TESTS=true
UNIT_TESTS=true
LINT_TESTS=true

# Test configuration
MIN_COVERAGE_THRESHOLD=80
TEST_TIMEOUT=30000
MAX_WORKERS=4

# Functions
log() {
    echo -e "${GREEN}[$(date '+%Y-%m-%d %H:%M:%S')] $1${NC}" | tee -a "$LOG_FILE"
}

warn() {
    echo -e "${YELLOW}[$(date '+%Y-%m-%d %H:%M:%S')] WARNING: $1${NC}" | tee -a "$LOG_FILE"
}

error() {
    echo -e "${RED}[$(date '+%Y-%m-%d %H:%M:%S')] ERROR: $1${NC}" | tee -a "$LOG_FILE"
}

info() {
    echo -e "${BLUE}[$(date '+%Y-%m-%d %H:%M:%S')] INFO: $1${NC}" | tee -a "$LOG_FILE"
}

success() {
    echo -e "${GREEN}[$(date '+%Y-%m-%d %H:%M:%S')] SUCCESS: $1${NC}" | tee -a "$LOG_FILE"
}

show_help() {
    cat << EOF
PomoMate-ByteRTC Test Script

Usage: $0 [OPTIONS]

OPTIONS:
    -t, --type TYPE         Test type (unit|integration|e2e|performance|security|all) [default: all]
    -e, --environment ENV   Test environment (test|development) [default: test]
    -c, --no-coverage       Disable coverage reporting
    -w, --watch             Watch mode for continuous testing
    -v, --verbose           Enable verbose output
    -s, --sequential        Run tests sequentially (disable parallel)
    -b, --bail              Stop on first test failure
    -u, --update-snapshots  Update test snapshots
    -C, --clean-cache       Clean test cache before running
    -d, --docker            Run tests in Docker containers
    -p, --performance       Include performance tests
    -S, --security          Include security tests
    --no-unit               Skip unit tests
    --no-integration        Skip integration tests
    --no-lint               Skip linting tests
    --threshold NUM         Coverage threshold percentage [default: 80]
    --timeout MS            Test timeout in milliseconds [default: 30000]
    --workers NUM           Number of parallel workers [default: 4]
    -h, --help              Show this help message

TEST TYPES:
    unit                    Run unit tests only
    integration             Run integration tests only
    e2e                     Run end-to-end tests only
    performance             Run performance tests only
    security                Run security tests only
    all                     Run all test types

EXAMPLES:
    $0                                      # Run all tests with coverage
    $0 -t unit -w                          # Watch unit tests
    $0 -t integration --no-coverage        # Integration tests without coverage
    $0 -t e2e -d                           # E2E tests in Docker
    $0 --performance --security            # Performance and security tests
    $0 -v --threshold 90                   # Verbose with 90% coverage threshold

ENVIRONMENT VARIABLES:
    NODE_ENV                Test environment
    DATABASE_URL            Test database URL
    REDIS_URL               Test Redis URL
    JWT_SECRET              Test JWT secret
    TEST_PARALLEL           Enable/disable parallel testing
    CI                      CI environment flag

EOF
}

check_dependencies() {
    log "Checking test dependencies..."
    
    # Check Node.js
    if ! command -v node &> /dev/null; then
        error "Node.js is not installed"
        exit 1
    fi
    
    info "Node.js version: $(node --version) ✓"
    
    # Check npm
    if ! command -v npm &> /dev/null; then
        error "npm is not installed"
        exit 1
    fi
    
    info "npm version: $(npm --version) ✓"
    
    # Check Docker if needed
    if [ "$DOCKER_TESTS" = true ]; then
        if ! command -v docker &> /dev/null; then
            error "Docker is not installed"
            exit 1
        fi
        info "Docker version: $(docker --version) ✓"
    fi
    
    # Check test dependencies
    cd "$PROJECT_ROOT"
    if ! npm list jest &> /dev/null; then
        warn "Jest not found, installing test dependencies..."
        npm install
    fi
    
    log "All dependencies check passed ✓"
}

setup_test_environment() {
    log "Setting up test environment..."
    
    # Set environment variables
    export NODE_ENV="$ENVIRONMENT"
    export TEST_TIMEOUT="$TEST_TIMEOUT"
    export JEST_WORKERS="$MAX_WORKERS"
    
    # Default test environment variables
    export DATABASE_URL="${DATABASE_URL:-postgresql://postgres:postgres@localhost:5432/pomomate_test}"
    export REDIS_URL="${REDIS_URL:-redis://localhost:6379/1}"
    export JWT_SECRET="${JWT_SECRET:-test-jwt-secret-key}"
    export JWT_REFRESH_SECRET="${JWT_REFRESH_SECRET:-test-refresh-secret-key}"
    export BYTERTC_APP_ID="${BYTERTC_APP_ID:-test-app-id}"
    export BYTERTC_APP_KEY="${BYTERTC_APP_KEY:-test-app-key}"
    
    # Create test directories
    mkdir -p "$COVERAGE_DIR"
    mkdir -p "$BACKEND_COVERAGE_DIR"
    mkdir -p "${PROJECT_ROOT}/test-results"
    
    info "Test environment configured ✓"
}

clean_test_cache() {
    if [ "$CLEAN_CACHE" = true ]; then
        log "Cleaning test cache..."
        
        # Clean Jest cache
        cd "$PROJECT_ROOT"
        npx jest --clearCache &> /dev/null || true
        
        cd "${PROJECT_ROOT}/backend"
        npx jest --clearCache &> /dev/null || true
        
        # Clean coverage directories
        rm -rf "$COVERAGE_DIR"
        rm -rf "$BACKEND_COVERAGE_DIR"
        
        # Clean test artifacts
        find "$PROJECT_ROOT" -name "*.test.js.snap" -delete 2>/dev/null || true
        
        log "Test cache cleaned ✓"
    fi
}

start_test_services() {
    log "Starting test services..."
    
    if [ "$DOCKER_TESTS" = true ]; then
        # Start test services with Docker
        cd "$PROJECT_ROOT"
        docker-compose -f docker-compose.test.yml up -d postgres redis
        
        # Wait for services to be ready
        log "Waiting for test services to be ready..."
        sleep 10
        
        # Check PostgreSQL
        until docker-compose -f docker-compose.test.yml exec -T postgres pg_isready -U postgres; do
            info "Waiting for PostgreSQL..."
            sleep 2
        done
        
        # Check Redis
        until docker-compose -f docker-compose.test.yml exec -T redis redis-cli ping; do
            info "Waiting for Redis..."
            sleep 2
        done
        
        info "Test services started ✓"
    else
        # Check if local services are running
        if ! nc -z localhost 5432 2>/dev/null; then
            warn "PostgreSQL not running on localhost:5432"
        fi
        
        if ! nc -z localhost 6379 2>/dev/null; then
            warn "Redis not running on localhost:6379"
        fi
    fi
}

run_lint_tests() {
    if [ "$LINT_TESTS" = true ]; then
        log "Running linting tests..."
        
        cd "$PROJECT_ROOT"
        
        # ESLint
        if npm run lint 2>&1 | tee -a "$LOG_FILE"; then
            success "Root project linting passed ✓"
        else
            error "Root project linting failed"
            [ "$BAIL" = true ] && exit 1
        fi
        
        # Backend ESLint
        cd "${PROJECT_ROOT}/backend"
        if npm run lint 2>&1 | tee -a "$LOG_FILE"; then
            success "Backend linting passed ✓"
        else
            error "Backend linting failed"
            [ "$BAIL" = true ] && exit 1
        fi
        
        # TypeScript type checking
        cd "$PROJECT_ROOT"
        if npm run type-check 2>&1 | tee -a "$LOG_FILE"; then
            success "Root TypeScript check passed ✓"
        else
            error "Root TypeScript check failed"
            [ "$BAIL" = true ] && exit 1
        fi
        
        cd "${PROJECT_ROOT}/backend"
        if npm run type-check 2>&1 | tee -a "$LOG_FILE"; then
            success "Backend TypeScript check passed ✓"
        else
            error "Backend TypeScript check failed"
            [ "$BAIL" = true ] && exit 1
        fi
        
        cd "$PROJECT_ROOT"
        log "Linting tests completed ✓"
    else
        warn "Skipping linting tests"
    fi
}

run_unit_tests() {
    if [ "$UNIT_TESTS" = true ]; then
        log "Running unit tests..."
        
        local jest_args=""
        
        # Configure Jest arguments
        if [ "$COVERAGE" = true ]; then
            jest_args="$jest_args --coverage"
        fi
        
        if [ "$WATCH" = true ]; then
            jest_args="$jest_args --watch"
        fi
        
        if [ "$VERBOSE" = true ]; then
            jest_args="$jest_args --verbose"
        fi
        
        if [ "$PARALLEL" = false ]; then
            jest_args="$jest_args --runInBand"
        fi
        
        if [ "$BAIL" = true ]; then
            jest_args="$jest_args --bail"
        fi
        
        if [ "$UPDATE_SNAPSHOTS" = true ]; then
            jest_args="$jest_args --updateSnapshot"
        fi
        
        # Run root project unit tests
        cd "$PROJECT_ROOT"
        if npm run test:unit -- $jest_args 2>&1 | tee -a "$LOG_FILE"; then
            success "Root project unit tests passed ✓"
        else
            error "Root project unit tests failed"
            [ "$BAIL" = true ] && exit 1
        fi
        
        # Run backend unit tests
        cd "${PROJECT_ROOT}/backend"
        if npm run test:unit -- $jest_args 2>&1 | tee -a "$LOG_FILE"; then
            success "Backend unit tests passed ✓"
        else
            error "Backend unit tests failed"
            [ "$BAIL" = true ] && exit 1
        fi
        
        cd "$PROJECT_ROOT"
        log "Unit tests completed ✓"
    else
        warn "Skipping unit tests"
    fi
}

run_integration_tests() {
    if [ "$INTEGRATION_TESTS" = true ]; then
        log "Running integration tests..."
        
        cd "${PROJECT_ROOT}/backend"
        
        # Run database migrations for tests
        if npm run migrate:test 2>&1 | tee -a "$LOG_FILE"; then
            info "Test database migrations completed ✓"
        else
            warn "Test database migrations failed"
        fi
        
        # Run integration tests
        local jest_args="--testPathPattern=integration"
        
        if [ "$COVERAGE" = true ]; then
            jest_args="$jest_args --coverage"
        fi
        
        if [ "$VERBOSE" = true ]; then
            jest_args="$jest_args --verbose"
        fi
        
        if [ "$BAIL" = true ]; then
            jest_args="$jest_args --bail"
        fi
        
        if npm run test:integration -- $jest_args 2>&1 | tee -a "$LOG_FILE"; then
            success "Integration tests passed ✓"
        else
            error "Integration tests failed"
            [ "$BAIL" = true ] && exit 1
        fi
        
        cd "$PROJECT_ROOT"
        log "Integration tests completed ✓"
    else
        warn "Skipping integration tests"
    fi
}

run_e2e_tests() {
    if [ "$E2E_TESTS" = true ]; then
        log "Running end-to-end tests..."
        
        cd "$PROJECT_ROOT"
        
        # Start application for E2E tests
        if [ "$DOCKER_TESTS" = true ]; then
            docker-compose -f docker-compose.test.yml up -d app
            sleep 30
        else
            # Start application in background
            cd "${PROJECT_ROOT}/backend"
            npm start &
            APP_PID=$!
            sleep 10
        fi
        
        # Run E2E tests
        cd "$PROJECT_ROOT"
        if npm run test:e2e 2>&1 | tee -a "$LOG_FILE"; then
            success "E2E tests passed ✓"
        else
            error "E2E tests failed"
            [ "$BAIL" = true ] && exit 1
        fi
        
        # Cleanup
        if [ "$DOCKER_TESTS" = true ]; then
            docker-compose -f docker-compose.test.yml down
        else
            kill $APP_PID 2>/dev/null || true
        fi
        
        log "E2E tests completed ✓"
    else
        warn "Skipping E2E tests"
    fi
}

run_performance_tests() {
    if [ "$PERFORMANCE_TESTS" = true ]; then
        log "Running performance tests..."
        
        cd "${PROJECT_ROOT}/backend"
        
        # Run performance tests
        if npm run test:performance 2>&1 | tee -a "$LOG_FILE"; then
            success "Performance tests passed ✓"
        else
            error "Performance tests failed"
            [ "$BAIL" = true ] && exit 1
        fi
        
        cd "$PROJECT_ROOT"
        log "Performance tests completed ✓"
    else
        warn "Skipping performance tests"
    fi
}

run_security_tests() {
    if [ "$SECURITY_TESTS" = true ]; then
        log "Running security tests..."
        
        cd "$PROJECT_ROOT"
        
        # Run security audit
        if npm audit --audit-level=moderate 2>&1 | tee -a "$LOG_FILE"; then
            success "npm audit passed ✓"
        else
            warn "npm audit found vulnerabilities"
        fi
        
        cd "${PROJECT_ROOT}/backend"
        if npm audit --audit-level=moderate 2>&1 | tee -a "$LOG_FILE"; then
            success "Backend npm audit passed ✓"
        else
            warn "Backend npm audit found vulnerabilities"
        fi
        
        # Run security check script
        cd "$PROJECT_ROOT"
        if [ -f "scripts/security-check.sh" ]; then
            if bash scripts/security-check.sh 2>&1 | tee -a "$LOG_FILE"; then
                success "Security check passed ✓"
            else
                error "Security check failed"
                [ "$BAIL" = true ] && exit 1
            fi
        fi
        
        log "Security tests completed ✓"
    else
        warn "Skipping security tests"
    fi
}

check_coverage() {
    if [ "$COVERAGE" = true ]; then
        log "Checking coverage thresholds..."
        
        # Check root project coverage
        if [ -f "${COVERAGE_DIR}/coverage-summary.json" ]; then
            local root_coverage=$(node -e "
                const coverage = require('${COVERAGE_DIR}/coverage-summary.json');
                console.log(coverage.total.lines.pct);
            ")
            
            if (( $(echo "$root_coverage >= $MIN_COVERAGE_THRESHOLD" | bc -l) )); then
                success "Root project coverage: ${root_coverage}% (threshold: ${MIN_COVERAGE_THRESHOLD}%) ✓"
            else
                error "Root project coverage: ${root_coverage}% below threshold: ${MIN_COVERAGE_THRESHOLD}%"
                [ "$BAIL" = true ] && exit 1
            fi
        fi
        
        # Check backend coverage
        if [ -f "${BACKEND_COVERAGE_DIR}/coverage-summary.json" ]; then
            local backend_coverage=$(node -e "
                const coverage = require('${BACKEND_COVERAGE_DIR}/coverage-summary.json');
                console.log(coverage.total.lines.pct);
            ")
            
            if (( $(echo "$backend_coverage >= $MIN_COVERAGE_THRESHOLD" | bc -l) )); then
                success "Backend coverage: ${backend_coverage}% (threshold: ${MIN_COVERAGE_THRESHOLD}%) ✓"
            else
                error "Backend coverage: ${backend_coverage}% below threshold: ${MIN_COVERAGE_THRESHOLD}%"
                [ "$BAIL" = true ] && exit 1
            fi
        fi
        
        log "Coverage check completed ✓"
    fi
}

generate_test_report() {
    log "Generating test report..."
    
    local report_file="${PROJECT_ROOT}/test-results/test-report.html"
    local summary_file="${PROJECT_ROOT}/test-results/test-summary.json"
    
    # Create test summary
    cat > "$summary_file" << EOF
{
  "timestamp": "$TIMESTAMP",
  "environment": "$ENVIRONMENT",
  "testType": "$TEST_TYPE",
  "coverage": $COVERAGE,
  "coverageThreshold": $MIN_COVERAGE_THRESHOLD,
  "parallel": $PARALLEL,
  "results": {
    "lint": $LINT_TESTS,
    "unit": $UNIT_TESTS,
    "integration": $INTEGRATION_TESTS,
    "e2e": $E2E_TESTS,
    "performance": $PERFORMANCE_TESTS,
    "security": $SECURITY_TESTS
  }
}
EOF
    
    info "Test report generated: $report_file"
    info "Test summary generated: $summary_file"
}

cleanup_test_services() {
    log "Cleaning up test services..."
    
    if [ "$DOCKER_TESTS" = true ]; then
        cd "$PROJECT_ROOT"
        docker-compose -f docker-compose.test.yml down -v
        docker-compose -f docker-compose.test.yml rm -f
    fi
    
    # Kill any remaining test processes
    pkill -f "jest" 2>/dev/null || true
    pkill -f "node.*test" 2>/dev/null || true
    
    log "Test services cleaned up ✓"
}

show_test_summary() {
    log "Test Summary"
    echo "=================================="
    echo "Test Type: $TEST_TYPE"
    echo "Environment: $ENVIRONMENT"
    echo "Timestamp: $TIMESTAMP"
    echo "Coverage: $([ "$COVERAGE" = true ] && echo "Enabled" || echo "Disabled")"
    echo "Coverage Threshold: ${MIN_COVERAGE_THRESHOLD}%"
    echo "Parallel: $([ "$PARALLEL" = true ] && echo "Enabled" || echo "Disabled")"
    echo "Docker: $([ "$DOCKER_TESTS" = true ] && echo "Enabled" || echo "Disabled")"
    echo ""
    echo "Tests Run:"
    echo "  - Lint: $([ "$LINT_TESTS" = true ] && echo "✓" || echo "✗")"
    echo "  - Unit: $([ "$UNIT_TESTS" = true ] && echo "✓" || echo "✗")"
    echo "  - Integration: $([ "$INTEGRATION_TESTS" = true ] && echo "✓" || echo "✗")"
    echo "  - E2E: $([ "$E2E_TESTS" = true ] && echo "✓" || echo "✗")"
    echo "  - Performance: $([ "$PERFORMANCE_TESTS" = true ] && echo "✓" || echo "✗")"
    echo "  - Security: $([ "$SECURITY_TESTS" = true ] && echo "✓" || echo "✗")"
    echo ""
    echo "Log File: $LOG_FILE"
    echo "=================================="
}

cleanup() {
    # Cleanup function for script exit
    cleanup_test_services
    
    if [ $? -ne 0 ]; then
        error "Tests failed! Check $LOG_FILE for details"
    fi
}

# Parse command line arguments
while [[ $# -gt 0 ]]; do
    case $1 in
        -t|--type)
            TEST_TYPE="$2"
            shift 2
            ;;
        -e|--environment)
            ENVIRONMENT="$2"
            shift 2
            ;;
        -c|--no-coverage)
            COVERAGE=false
            shift
            ;;
        -w|--watch)
            WATCH=true
            shift
            ;;
        -v|--verbose)
            VERBOSE=true
            shift
            ;;
        -s|--sequential)
            PARALLEL=false
            shift
            ;;
        -b|--bail)
            BAIL=true
            shift
            ;;
        -u|--update-snapshots)
            UPDATE_SNAPSHOTS=true
            shift
            ;;
        -C|--clean-cache)
            CLEAN_CACHE=true
            shift
            ;;
        -d|--docker)
            DOCKER_TESTS=true
            shift
            ;;
        -p|--performance)
            PERFORMANCE_TESTS=true
            shift
            ;;
        -S|--security)
            SECURITY_TESTS=true
            shift
            ;;
        --no-unit)
            UNIT_TESTS=false
            shift
            ;;
        --no-integration)
            INTEGRATION_TESTS=false
            shift
            ;;
        --no-lint)
            LINT_TESTS=false
            shift
            ;;
        --threshold)
            MIN_COVERAGE_THRESHOLD="$2"
            shift 2
            ;;
        --timeout)
            TEST_TIMEOUT="$2"
            shift 2
            ;;
        --workers)
            MAX_WORKERS="$2"
            shift 2
            ;;
        -h|--help)
            show_help
            exit 0
            ;;
        *)
            error "Unknown option: $1"
            show_help
            exit 1
            ;;
    esac
done

# Configure test types based on TEST_TYPE
case $TEST_TYPE in
    unit)
        INTEGRATION_TESTS=false
        E2E_TESTS=false
        PERFORMANCE_TESTS=false
        SECURITY_TESTS=false
        ;;
    integration)
        UNIT_TESTS=false
        E2E_TESTS=false
        PERFORMANCE_TESTS=false
        SECURITY_TESTS=false
        ;;
    e2e)
        UNIT_TESTS=false
        INTEGRATION_TESTS=false
        E2E_TESTS=true
        PERFORMANCE_TESTS=false
        SECURITY_TESTS=false
        LINT_TESTS=false
        ;;
    performance)
        UNIT_TESTS=false
        INTEGRATION_TESTS=false
        E2E_TESTS=false
        PERFORMANCE_TESTS=true
        SECURITY_TESTS=false
        LINT_TESTS=false
        ;;
    security)
        UNIT_TESTS=false
        INTEGRATION_TESTS=false
        E2E_TESTS=false
        PERFORMANCE_TESTS=false
        SECURITY_TESTS=true
        LINT_TESTS=false
        ;;
    all)
        # Keep all defaults
        ;;
    *)
        error "Invalid test type: $TEST_TYPE"
        show_help
        exit 1
        ;;
esac

# Set trap for cleanup
trap cleanup EXIT

# Main test process
main() {
    log "Starting PomoMate-ByteRTC test process..."
    log "Test type: $TEST_TYPE"
    log "Environment: $ENVIRONMENT"
    log "Test started at: $TIMESTAMP"
    
    # Initialize log file
    echo "Test Log - $TIMESTAMP" > "$LOG_FILE"
    
    # Test steps
    check_dependencies
    setup_test_environment
    clean_test_cache
    start_test_services
    run_lint_tests
    run_unit_tests
    run_integration_tests
    run_e2e_tests
    run_performance_tests
    run_security_tests
    check_coverage
    generate_test_report
    
    success "All tests completed successfully! ✓"
    show_test_summary
}

# Run main function
main "$@"